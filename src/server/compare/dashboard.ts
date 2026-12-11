import "server-only";

import { z } from "zod";

import {
  countDecisions,
  countStars,
  EMPTY_AUDIENCE,
  EMPTY_DECISIONS,
  fillDays,
  groupComparisons,
  type AudienceTotals,
  type DailyComparisons,
  type DecisionCounts,
} from "@/lib/admin-metrics";
import { getAdminEmails } from "@/lib/env";
import { compareLiveEnabled, compareRpc } from "@/server/compare/live";
import { createServiceRoleClient } from "@/server/supabase-admin";

type CompareDashboard = {
  /** 누적. 관리자 계정 제외 */
  audience: AudienceTotals;
  /** 기간. 관리자 계정 제외 */
  daily: DailyComparisons[];
  /** 누적 별점 1~5 개수. 관리자 계정 제외 */
  stars: number[];
  /** 기간. 이벤트에는 계정 이메일이 없어 관리자 사용이 섞일 수 있다 */
  decisions: DecisionCounts;
  /** 일부 값을 불러오지 못했으면 false */
  complete: boolean;
};

const audienceSchema = z.object({
  joined: z.number(),
  submitted: z.number(),
  compared: z.number(),
  copied: z.number(),
  alerts: z.number(),
  ratings: z.number(),
  average: z.number().nullable(),
});

/** 비교 화면(/compare) 지표. 본문 없이 개수와 시각만 읽는다. */
export async function loadCompareDashboard(
  from: string,
  to: string,
): Promise<CompareDashboard | null> {
  if (!compareLiveEnabled()) return null;
  const db = createServiceRoleClient();
  const internalEmails = getAdminEmails();
  let complete = true;

  const audience = audienceSchema.safeParse(
    await compareRpc("compare_beta_audience_metrics", {
      p_internal_emails: internalEmails,
    }).catch(() => null),
  );
  if (!audience.success) complete = false;

  // 관리자 계정은 이메일로만 알 수 있어 계정 목록에서 id를 찾는다.
  const internalIds = new Set<string>();
  if (internalEmails.length > 0) {
    const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 });
    if (error) complete = false;
    for (const user of data?.users ?? []) {
      if (user.email && internalEmails.includes(user.email.toLowerCase()))
        internalIds.add(user.id);
    }
  }
  const external = <T extends { user_id: string }>(rows: T[] | null) =>
    (rows ?? []).filter((row) => !internalIds.has(row.user_id));

  const { data: turns, error: turnsError } = await db
    .from("compare_turns")
    .select("user_id, finalized_at")
    .eq("status", "committed")
    .gte("finalized_at", `${from}T00:00:00+09:00`)
    .lte("finalized_at", `${to}T23:59:59.999+09:00`);
  if (turnsError) complete = false;

  const { data: surveys, error: surveysError } = await db
    .from("compare_surveys")
    .select("user_id, stars");
  if (surveysError) complete = false;

  const { data: decisions, error: decisionsError } = await db
    .from("events")
    .select("props")
    .eq("event_name", "compare_decision")
    .gte("occurred_at", `${from}T00:00:00+09:00`)
    .lte("occurred_at", `${to}T23:59:59.999+09:00`);
  if (decisionsError) complete = false;

  return {
    audience: audience.success ? audience.data : EMPTY_AUDIENCE,
    daily: fillDays(
      from,
      to,
      groupComparisons(
        external((turns ?? []) as { user_id: string; finalized_at: string }[]),
      ),
    ),
    stars: countStars(
      external((surveys ?? []) as { user_id: string; stars: number }[]),
    ),
    decisions: decisions
      ? countDecisions(decisions as { props: Record<string, unknown> | null }[])
      : EMPTY_DECISIONS,
    complete,
  };
}
