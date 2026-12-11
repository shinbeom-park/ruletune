import "server-only";

import { z } from "zod";
import {
  compareAccountStateSchema,
  compareErrorSchema,
  type CompareError,
} from "@/lib/compare/contract";
import {
  ENV_KEYS,
  getAdminEmails,
  getOpenAiUsdPerMtok,
  getUsdKrw,
  isMockAuthEnabled,
} from "@/lib/env";
import { LIMITS } from "@/lib/limits";
import { RULETUNE_ORIGIN } from "@/lib/auth-redirect";
import {
  comparePrivacyContact,
  comparePrivacyEffectiveDate,
} from "@/lib/compare/privacy";
import { detectMatches } from "@/lib/masking";
import { getSessionUser } from "@/server/auth";
import { createServiceRoleClient } from "@/server/supabase-admin";
import { CompareProviderError } from "./provider";

type ErrorCode = CompareError["error"];
const status: Record<ErrorCode, number> = {
  disabled: 404,
  unauthenticated: 401,
  invalid: 400,
  sensitive_input: 400,
  not_instructions: 422,
  capacity_closed: 403,
  turn_limit: 409,
  budget_temporarily_blocked: 503,
  budget_hard_stop: 503,
  conflict: 409,
  provider_failure: 502,
};

class LiveCompareError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export function compareLiveEnabled() {
  return (
    process.env[ENV_KEYS.compareEnabled] === "1" &&
    !isMockAuthEnabled() &&
    (process.env.VERCEL_ENV !== "production" || Boolean(comparePrivacyUrl()))
  );
}

export function comparePrivacyUrl() {
  const raw = process.env[ENV_KEYS.comparePrivacyUrl];
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return undefined;
    if (
      process.env.VERCEL_ENV === "production" &&
      url.origin === RULETUNE_ORIGIN &&
      url.pathname.replace(/\/$/, "") === "/privacy" &&
      !(comparePrivacyContact() && comparePrivacyEffectiveDate())
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export function json(body: unknown, responseStatus = 200) {
  return Response.json(body, {
    status: responseStatus,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function liveRoute(handler: () => Promise<Response>) {
  try {
    if (!compareLiveEnabled()) throw new LiveCompareError("disabled");
    return await handler();
  } catch (error) {
    const code =
      error instanceof LiveCompareError || error instanceof CompareProviderError
        ? error.code
        : "provider_failure";
    return json({ error: code }, status[code]);
  }
}

export async function readBody<T>(request: Request, schema: z.ZodType<T>) {
  if (
    !/^application\/json(?:;|$)/i.test(
      request.headers.get("content-type") ?? "",
    )
  ) {
    throw new LiveCompareError("invalid");
  }
  const payload: unknown = await request.json().catch(() => null);
  const result = schema.safeParse(payload);
  if (!result.success) throw new LiveCompareError("invalid");
  return result.data;
}

export function requireMasked(...texts: (string | undefined)[]) {
  if (texts.some((text) => text && detectMatches(text).length > 0)) {
    throw new LiveCompareError("sensitive_input");
  }
}

export async function compareUser() {
  const user = await getSessionUser();
  if (!user) throw new LiveCompareError("unauthenticated");
  const { freeTurns, internalFreeTurns, surveyBonusTurns } = LIMITS.compare;
  const internal = Boolean(
    user.email && getAdminEmails().includes(user.email.toLowerCase()),
  );
  const allowance = internal
    ? z
        .number()
        .int()
        .min(internalFreeTurns)
        .parse(
          await compareRpc("compare_internal_free_turns", {
            p_user: user.authUserId,
            p_free: internalFreeTurns,
            p_bonus: surveyBonusTurns,
          }),
        )
    : freeTurns;
  return {
    p_user: user.authUserId,
    p_capacity: LIMITS.compare.capacity,
    p_free: allowance,
    p_bonus: surveyBonusTurns,
  };
}

export async function compareRpc(name: string, args: Record<string, unknown>) {
  const db = createServiceRoleClient();
  const { data, error } = await db.rpc(name, args);
  if (error) throw new LiveCompareError("provider_failure");
  const parsedError = compareErrorSchema.safeParse(data);
  if (parsedError.success) throw new LiveCompareError(parsedError.data.error);
  return data as unknown;
}

export async function compareAccountRpc(
  name: string,
  args: Record<string, unknown>,
) {
  return compareAccountStateSchema.parse(await compareRpc(name, args));
}

export async function finishTurn(
  userId: string,
  requestId: string,
  attemptId: string,
  ready: boolean,
) {
  const result = await compareRpc("finish_compare_turn", {
    p_user: userId,
    p_request: requestId,
    p_attempt: attemptId,
    p_ready: ready,
  });
  if (ready && result !== true) throw new LiveCompareError("conflict");
}

function estimateCallCost(text: string, completionLimit: number) {
  const rates = getOpenAiUsdPerMtok();
  const maxInput = new TextEncoder().encode(text).length + 2_048;
  return Math.ceil(
    ((maxInput * rates.input + completionLimit * rates.output) * getUsdKrw()) /
      1_000_000,
  );
}

const reservationSchema = z.object({ reservation_id: z.uuid() });

export async function withCompareBudget<T>(
  userId: string,
  bodies: string[],
  completionLimit: number,
  run: () => Promise<{
    data: T;
    spentKrw: number | null;
    unmeteredCalls?: number;
  }>,
) {
  const estimates = bodies
    .map((body) => estimateCallCost(body, completionLimit))
    .sort((a, b) => b - a);
  const { reservation_id: reservationId } = reservationSchema.parse(
    await compareRpc("reserve_compare_budget", {
      p_user: userId,
      p_est: estimates.reduce((sum, estimate) => sum + estimate, 0),
      p_cap: LIMITS.compare.budgetHardStopKrw,
    }),
  );

  const estimateUnmetered = (count: number) =>
    estimates.slice(0, count).reduce((sum, estimate) => sum + estimate, 0);
  async function settle(spent: number) {
    const result = z.object({ ok: z.literal(true) }).safeParse(
      await compareRpc("settle_budget", {
        p_id: reservationId,
        p_spent: spent,
        p_called: spent > 0,
      }),
    );
    if (!result.success) throw new LiveCompareError("provider_failure");
  }

  let result: Awaited<ReturnType<typeof run>>;
  try {
    result = await run();
  } catch (error) {
    const spent =
      error instanceof CompareProviderError
        ? error.spentKrw + estimateUnmetered(error.unmeteredCalls)
        : estimateUnmetered(estimates.length);
    await settle(spent);
    throw error;
  }
  await settle(
    (result.spentKrw ?? 0) +
      estimateUnmetered(
        result.unmeteredCalls ?? Number(result.spentKrw === null),
      ),
  );
  return result.data;
}
