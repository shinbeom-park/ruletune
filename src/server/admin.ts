import "server-only";

import { getAdminEmails } from "@/lib/env";
import { getSessionUser } from "@/server/auth";
import { emitEvent } from "@/server/events";
import { getStore, isUsingMemoryStore } from "@/server/store";
import { createServiceRoleClient } from "@/server/supabase-admin";

type AdminAccess =
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>> }
  | { ok: false; reason: "unauthenticated" | "not_allowlisted" };

export async function authorizeAdmin(sessionId: string): Promise<AdminAccess> {
  const user = await getSessionUser();
  if (!user) {
    await emitEvent({
      event_name: "admin_opened",
      user_id: null,
      session_id: sessionId,
      job_id: null,
      props: { access: "denied", reason: "unauthenticated" },
    });
    return { ok: false, reason: "unauthenticated" };
  }
  const allow = getAdminEmails();
  const email = user.email?.toLowerCase() ?? "";
  if (!allow.includes(email)) {
    await emitEvent({
      event_name: "admin_opened",
      user_id: user.analyticsUserId,
      session_id: sessionId,
      job_id: null,
      props: { access: "denied", reason: "not_allowlisted" },
    });
    return { ok: false, reason: "not_allowlisted" };
  }
  await emitEvent({
    event_name: "admin_opened",
    user_id: user.analyticsUserId,
    session_id: sessionId,
    job_id: null,
    props: { access: "allowed", reason: "ok" },
  });
  return { ok: true, user };
}

function inRange(iso: string, from: string, to: string) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return day >= from && day <= to;
}

function sumNumeric(rows: Record<string, unknown>[], key: string) {
  return rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
}

function blockReasonsFromEvents(
  events: { event_name: string; props: Record<string, unknown> }[],
) {
  const counts: Record<string, number> = {};
  for (const event of events) {
    if (event.event_name !== "limit_blocked") continue;
    const reason = String(event.props.block_reason ?? "other");
    counts[reason] = (counts[reason] ?? 0) + 1;
  }
  return Object.entries(counts).map(([block_reason, count]) => ({
    block_reason,
    count,
  }));
}

export async function loadAdminMetrics(from: string, to: string) {
  if (!isUsingMemoryStore()) {
    const db = createServiceRoleClient();
    const { data: funnel } = await db
      .from("v_daily_funnel")
      .select("*")
      .gte("day", from)
      .lte("day", to)
      .order("day", { ascending: false });
    const { data: value } = await db
      .from("v_value_signals")
      .select("*")
      .gte("day", from)
      .lte("day", to)
      .order("day", { ascending: false });
    const { data: budgetDaily } = await db
      .from("v_budget_daily")
      .select("*")
      .gte("day", from)
      .lte("day", to)
      .order("day", { ascending: false });
    const { data: budget } = await db
      .from("v_budget")
      .select("*")
      .maybeSingle();
    const { count: completions } = await db
      .from("credit_ledger")
      .select("id", { count: "exact", head: true })
      .eq("reason", "job_success_debit")
      .gte("created_at", `${from}T00:00:00+09:00`)
      .lte("created_at", `${to}T23:59:59.999+09:00`);
    const { count: alerts } = await db
      .from("launch_alerts")
      .select("email", { count: "exact", head: true });
    const { data: adminEvents } = await db
      .from("events")
      .select("event_name, occurred_at, props, user_id")
      .eq("event_name", "admin_opened")
      .order("occurred_at", { ascending: false })
      .limit(50);
    const { data: blocked } = await db
      .from("events")
      .select("event_name, props, occurred_at")
      .eq("event_name", "limit_blocked")
      .gte("occurred_at", `${from}T00:00:00+09:00`)
      .lte("occurred_at", `${to}T23:59:59.999+09:00`);
    const funnelRows = (funnel ?? []) as Record<string, unknown>[];
    const valueRows = (value ?? []) as Record<string, unknown>[];
    return {
      funnel: funnelRows,
      value: valueRows,
      budgetDaily: budgetDaily ?? [],
      budget: budget ?? null,
      totals: {
        submit_clicked_count: sumNumeric(funnelRows, "submit_clicked_count"),
        confirm_sent_count: sumNumeric(funnelRows, "confirm_sent_count"),
        server_pii_blocked_count: sumNumeric(
          funnelRows,
          "server_pii_blocked_count",
        ),
        job_submitted_count: sumNumeric(funnelRows, "job_submitted_count"),
        generate_requested_count: sumNumeric(
          funnelRows,
          "generate_requested_count",
        ),
        completed_count: sumNumeric(funnelRows, "completed_count"),
        completed_changed_count: sumNumeric(
          funnelRows,
          "completed_changed_count",
        ),
        completed_kept_count: sumNumeric(funnelRows, "completed_kept_count"),
        failed_count: sumNumeric(funnelRows, "failed_count"),
        unique_users_completed: sumNumeric(
          funnelRows,
          "unique_users_completed",
        ),
        final_copy_count: sumNumeric(valueRows, "final_copy_count"),
        original_copy_count: sumNumeric(valueRows, "original_copy_count"),
        applied_yes: sumNumeric(valueRows, "applied_yes"),
        applied_no: sumNumeric(valueRows, "applied_no"),
        applied_skipped: sumNumeric(valueRows, "applied_skipped"),
        outcome_better: sumNumeric(valueRows, "outcome_better"),
        outcome_same: sumNumeric(valueRows, "outcome_same"),
        outcome_worse: sumNumeric(valueRows, "outcome_worse"),
        outcome_skipped: sumNumeric(valueRows, "outcome_skipped"),
        launch_alert_unique_count: sumNumeric(
          valueRows,
          "launch_alert_unique_count",
        ),
        launch_alert_duplicate_count: sumNumeric(
          valueRows,
          "launch_alert_duplicate_count",
        ),
      },
      ledgerCompletions: completions ?? 0,
      launchAlertUniqueTotal: alerts ?? 0,
      adminAccess: adminEvents ?? [],
      blockReasons: blockReasonsFromEvents(blocked ?? []),
    };
  }

  const store = getStore();
  const events = await store.listEvents();
  const ranged = events.filter((event) => inRange(event.occurredAt, from, to));
  const count = (
    name: string,
    extra?: (event: (typeof ranged)[0]) => boolean,
  ) =>
    ranged.filter(
      (event) => event.event_name === name && (!extra || extra(event)),
    ).length;
  const reservations = await store.listReservations();
  const spentKrw = reservations
    .filter((row) => row.status === "captured")
    .reduce((sum, row) => sum + row.spentKrw, 0);
  const reservedKrw = reservations
    .filter((row) => row.status === "held")
    .reduce((sum, row) => sum + row.reservedKrw, 0);
  const budgetState = await store.getBudgetState();
  const ledger = await store.listAllLedger();
  const ledgerCompletions = ledger.filter(
    (row) =>
      row.reason === "job_success_debit" && inRange(row.createdAt, from, to),
  ).length;

  const funnelRow = {
    day: to,
    submit_clicked_count: count("submit_clicked"),
    confirm_sent_count: count("confirm_sent"),
    server_pii_blocked_count: count("server_pii_blocked"),
    job_submitted_count: count("job_submitted"),
    answers_submitted_count: count("answers_submitted"),
    auto_organize_count: count(
      "answers_submitted",
      (event) => event.props.submit_kind === "auto_organize",
    ),
    generate_requested_count: count("generate_requested"),
    completed_count: count("job_completed"),
    completed_changed_count: count(
      "job_completed",
      (event) => event.props.result_kind === "changed",
    ),
    completed_kept_count: count(
      "job_completed",
      (event) => event.props.result_kind === "kept",
    ),
    failed_count: count("job_failed"),
    completion_rate:
      count("job_submitted") === 0
        ? null
        : count("job_completed") / count("job_submitted"),
    unique_users_completed: new Set(
      ranged
        .filter((event) => event.event_name === "job_completed")
        .map((event) => event.user_id)
        .filter(Boolean),
    ).size,
  };

  const appliedLast = new Map<string, string>();
  const outcomeLast = new Map<string, string>();
  for (const event of ranged) {
    if (event.event_name === "feedback_applied" && event.job_id) {
      appliedLast.set(event.job_id, String(event.props.applied));
    }
    if (event.event_name === "feedback_outcome" && event.job_id) {
      outcomeLast.set(event.job_id, String(event.props.outcome));
    }
  }
  const completedJobs = ranged.filter(
    (event) => event.event_name === "job_completed",
  );
  const appliedValues = completedJobs.map(
    (event) => (event.job_id && appliedLast.get(event.job_id)) || "skipped",
  );

  const valueRow = {
    day: to,
    completed_count: completedJobs.length,
    final_copy_count: count(
      "result_copied",
      (event) => event.props.copy_kind === "final",
    ),
    original_copy_count: count(
      "result_copied",
      (event) => event.props.copy_kind === "original",
    ),
    applied_yes: appliedValues.filter((value) => value === "yes").length,
    applied_no: appliedValues.filter((value) => value === "no").length,
    applied_skipped: appliedValues.filter((value) => value === "skipped")
      .length,
    outcome_better: [...outcomeLast.values()].filter(
      (value) => value === "better",
    ).length,
    outcome_same: [...outcomeLast.values()].filter((value) => value === "same")
      .length,
    outcome_worse: [...outcomeLast.values()].filter(
      (value) => value === "worse",
    ).length,
    outcome_skipped: completedJobs.filter((event) => {
      const applied = event.job_id ? appliedLast.get(event.job_id) : undefined;
      const outcome = event.job_id ? outcomeLast.get(event.job_id) : undefined;
      return applied !== "yes" || !outcome || outcome === "skipped";
    }).length,
    launch_alert_unique_count: count(
      "launch_alert_requested",
      (event) => event.props.is_duplicate === false,
    ),
    launch_alert_duplicate_count: count(
      "launch_alert_requested",
      (event) => event.props.is_duplicate === true,
    ),
    visit_reason_collected: false,
    judgment_clarity_collected: false,
  };

  const launchAlertUniqueTotal = await store.countLaunchAlerts();
  return {
    funnel: [funnelRow],
    value: [valueRow],
    budgetDaily: [
      {
        day: to,
        spent_krw: spentKrw,
        reserved_open_krw: reservedKrw,
        ai_call_count: reservations.filter((row) => row.providerCalled).length,
        jobs_completed: ledgerCompletions,
        jobs_failed: count("job_failed"),
        calls_over_max_jobs: 0,
        limit_blocked_daily_cap: count(
          "limit_blocked",
          (event) => event.props.block_reason === "daily_cap",
        ),
        limit_blocked_char: count(
          "limit_blocked",
          (event) => event.props.block_reason === "char_limit",
        ),
        wait_expired_count: count(
          "wait_closed",
          (event) => event.props.action === "expired",
        ),
        budget_temp_blocked_count: count("budget_temporarily_blocked"),
        pii_blocked_count: count("server_pii_blocked"),
      },
    ],
    budget: {
      limit_krw: budgetState.limitKrw,
      spent_krw: spentKrw,
      reserved_krw: reservedKrw,
      remaining_krw: Math.max(budgetState.limitKrw - spentKrw - reservedKrw, 0),
      hard_stop_active: budgetState.hardStopActive,
      hard_stop_at: budgetState.hardStopAt,
      hard_stop_reason: budgetState.hardStopReason,
      calls_after_stop: 0,
      call_rejects_after_stop: events.filter(
        (event) => event.event_name === "call_blocked_after_stop",
      ).length,
      launch_alert_unique_total: launchAlertUniqueTotal,
    },
    totals: {
      ...funnelRow,
      final_copy_count: valueRow.final_copy_count,
      original_copy_count: valueRow.original_copy_count,
      applied_yes: valueRow.applied_yes,
      applied_no: valueRow.applied_no,
      applied_skipped: valueRow.applied_skipped,
      outcome_better: valueRow.outcome_better,
      outcome_same: valueRow.outcome_same,
      outcome_worse: valueRow.outcome_worse,
      outcome_skipped: valueRow.outcome_skipped,
      launch_alert_unique_count: valueRow.launch_alert_unique_count,
      launch_alert_duplicate_count: valueRow.launch_alert_duplicate_count,
    },
    ledgerCompletions,
    launchAlertUniqueTotal,
    adminAccess: events
      .filter((event) => event.event_name === "admin_opened")
      .slice(-50)
      .reverse(),
    blockReasons: blockReasonsFromEvents(ranged),
  };
}
