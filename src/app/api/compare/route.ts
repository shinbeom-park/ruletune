import {
  compareRequestSchema,
  type CompareError,
} from "@/lib/compare/contract";
import { isMockAuthEnabled } from "@/lib/env";
import { getMockCompareResponse } from "@/server/compare/mock";
import {
  compareAccountRpc,
  compareLiveEnabled,
  compareUser,
  finishTurn,
  json,
  liveRoute,
  readBody,
  requireMasked,
  withCompareBudget,
} from "@/server/compare/live";
import {
  ANSWER_COMPLETION_LIMIT,
  COMPARE_CALLS,
  generateComparisonAnswers,
} from "@/server/compare/provider";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (compareLiveEnabled()) {
    return liveRoute(async () => {
      const user = await compareUser();
      const input = await readBody(request, compareRequestSchema);
      const { requestId, originalMasked, improvedMasked, questionMasked } =
        input;
      requireMasked(
        originalMasked,
        improvedMasked,
        questionMasked,
        input.previousAnswers?.existing,
        input.previousAnswers?.improved,
      );
      const attemptId = crypto.randomUUID();
      await compareAccountRpc("begin_compare_turn", {
        ...user,
        p_request: requestId,
        p_attempt: attemptId,
      });

      try {
        const { notes, verdict, ...answers } = await withCompareBudget(
          user.p_user,
          Array.from({ length: COMPARE_CALLS }, () => JSON.stringify(input)),
          ANSWER_COMPLETION_LIMIT,
          () => generateComparisonAnswers(input, { signal: request.signal }),
        );
        if (request.signal.aborted) {
          await finishTurn(user.p_user, requestId, attemptId, false);
          return json({ error: "provider_failure" }, 502);
        }
        await finishTurn(user.p_user, requestId, attemptId, true);
        return json({ requestId, attemptId, answers, notes, verdict });
      } catch (error) {
        await finishTurn(user.p_user, requestId, attemptId, false);
        throw error;
      }
    });
  }

  if (process.env.ALLOW_MOCK !== "1" || !isMockAuthEnabled()) {
    return Response.json({ error: "disabled" } satisfies CompareError, {
      status: 404,
    });
  }

  const payload: unknown = await request.json().catch(() => null);
  const result = compareRequestSchema.safeParse(payload);
  if (!result.success) {
    return Response.json({ error: "invalid" } satisfies CompareError, {
      status: 400,
    });
  }

  return Response.json(getMockCompareResponse(result.data.requestId));
}
