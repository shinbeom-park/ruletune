import { z } from "zod";

import {
  compareSurveySourceSchema,
  compareSurveyStarsSchema,
  compareTargetSchema,
} from "@/lib/compare/contract";
import { LIMITS } from "@/lib/limits";

export const CLIENT_EVENT_NAMES = [
  "submit_clicked",
  "confirm_sent",
  "answers_submitted",
  "result_copied",
  "feedback_applied",
  "feedback_outcome",
  "wait_closed",
  "compare_decision",
] as const;

type ClientEventName = (typeof CLIENT_EVENT_NAMES)[number];

const ANALYTICS_EVENT_NAMES = [
  "submit_clicked",
  "confirm_sent",
  "server_pii_blocked",
  "job_submitted",
  "answers_submitted",
  "generate_requested",
  "job_completed",
  "job_failed",
  "result_copied",
  "feedback_applied",
  "feedback_outcome",
  "launch_alert_requested",
  "visit_reason_answered",
  "judgment_clarity_answered",
  "limit_blocked",
  "budget_temporarily_blocked",
  "budget_hard_stop",
  "call_blocked_after_stop",
  "wait_closed",
  "admin_opened",
  "compare_completed",
  "compare_failed",
  "compare_cancelled",
  "compare_turn_blocked",
  "compare_instruction_copied",
  "compare_survey_submitted",
  "compare_decision",
] as const;

type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

const uuid = z.uuid();
const isoTime = z.iso.datetime({ offset: true });
const targetService = z.enum(["chatgpt", "claude"]);

const EVENT_PROP_SCHEMAS = {
  submit_clicked: z.strictObject({
    screen: z.enum(["s01", "s02"]),
    is_logged_in: z.boolean(),
    target_service: targetService,
    original_char_count: z.number().int().nonnegative(),
    blocked: z.boolean(),
    block_reason: z.enum([
      "none",
      "empty",
      "char_limit",
      "daily_cap",
      "in_progress",
      "no_credit",
      "waiting_credit",
      "beta_closed",
      "budget_temp",
    ]),
  }),
  confirm_sent: z.strictObject({
    target_service: targetService,
    original_char_count: z.number().int().nonnegative(),
    required_mask_count: z.number().int().nonnegative(),
    recommended_mask_count: z.number().int().nonnegative(),
    manual_mask_count: z.number().int().nonnegative(),
  }),
  server_pii_blocked: z.strictObject({
    pii_type_count: z.number().int().min(1).max(7),
    pii_hit_count: z.number().int().positive(),
    has_rrn: z.boolean(),
    has_alien_reg: z.boolean(),
    has_passport: z.boolean(),
    has_driver_license: z.boolean(),
    has_password: z.boolean(),
    has_token: z.boolean(),
    has_address: z.boolean(),
  }),
  job_submitted: z.strictObject({
    target_service: targetService,
    original_char_count: z.number().int().nonnegative(),
    reserved_krw: z.number().int().nonnegative(),
  }),
  answers_submitted: z.strictObject({
    submit_kind: z.enum(["answer_send", "auto_organize"]),
    question_count: z.number().int().nonnegative(),
    answered_count: z.number().int().nonnegative(),
    skipped_count: z.number().int().nonnegative(),
    needs_explain_count: z.number().int().nonnegative(),
  }),
  generate_requested: z.strictObject({
    source: z.enum(["no_questions", "first_submit", "after_explain", "resume"]),
    ai_call_index: z.number().int().min(1).max(4),
    is_retry: z.boolean(),
  }),
  job_completed: z.strictObject({
    result_kind: z.enum(["changed", "kept"]),
    credit_deducted: z.literal(1),
    ai_call_count: z.number().int().min(1).max(4),
    target_service: targetService,
  }),
  job_failed: z.strictObject({
    fail_stage: z.enum(["analysis", "explain", "generate", "validate", "save"]),
    ai_call_count: z.number().int().nonnegative(),
    credit_deducted: z.literal(0),
    spent_krw: z.number().int().nonnegative(),
  }),
  result_copied: z.strictObject({
    copy_kind: z.enum(["final", "original"]),
    screen: z.enum(["s07a", "s07b", "s07c", "s09", "s17"]),
    restore_state: z.enum(["restored", "partial", "masked"]),
  }),
  feedback_applied: z.strictObject({
    applied: z.enum(["yes", "no", "skipped"]),
  }),
  feedback_outcome: z.strictObject({
    outcome: z.enum(["better", "same", "worse", "skipped"]),
  }),
  launch_alert_requested: z.strictObject({
    is_logged_in: z.boolean(),
    is_duplicate: z.boolean(),
    screen: z.enum(["s12", "s14a", "s14b"]),
  }),
  visit_reason_answered: z.strictObject({
    reason: z.enum(["new_model", "other", "skipped"]),
  }),
  judgment_clarity_answered: z.strictObject({
    clarity: z.enum(["clear", "not_clear", "skipped"]),
  }),
  limit_blocked: z.strictObject({
    block_reason: z.enum([
      "empty",
      "char_limit",
      "daily_cap",
      "in_progress",
      "no_credit",
      "waiting_credit",
      "other_input_limit",
    ]),
    original_char_count: z.number().int().nonnegative(),
    daily_job_count: z.number().int().nonnegative(),
  }),
  budget_temporarily_blocked: z.strictObject({
    spent_krw: z.number().int().nonnegative(),
    reserved_krw: z.number().int().nonnegative(),
    remaining_krw: z.number().int().nonnegative(),
  }),
  budget_hard_stop: z.strictObject({
    reason: z.enum(["cap_reached", "provider_limit"]),
    spent_krw: z.number().int().nonnegative(),
    reserved_krw: z.number().int().nonnegative(),
    limit_krw: z.number().int().positive(),
  }),
  call_blocked_after_stop: z.strictObject({
    requested_call_kind: z.enum(["analysis", "explain", "generate", "retry"]),
    provider_called: z.literal(false),
  }),
  wait_closed: z.strictObject({
    action: z.enum(["expired", "cancelled", "resumed"]),
    unused_reservation_released: z.boolean(),
    credit_kept: z.boolean(),
  }),
  admin_opened: z.strictObject({
    access: z.enum(["allowed", "denied"]),
    reason: z.enum(["ok", "unauthenticated", "not_allowlisted"]),
  }),
  compare_completed: z.strictObject({
    used_turns: z
      .number()
      .int()
      .min(1)
      .max(LIMITS.compare.freeTurns + LIMITS.compare.surveyBonusTurns),
  }),
  compare_failed: z.strictObject({
    stage: z.enum(["existing", "improved", "both"]),
  }),
  compare_cancelled: z.strictObject({}),
  compare_turn_blocked: z.strictObject({
    allowance: z.union([
      z.literal(LIMITS.compare.freeTurns),
      z.literal(LIMITS.compare.freeTurns + LIMITS.compare.surveyBonusTurns),
    ]),
  }),
  compare_instruction_copied: z.strictObject({}),
  compare_survey_submitted: z.strictObject({
    stars: compareSurveyStarsSchema,
    source: compareSurveySourceSchema,
    has_opinion: z.boolean(),
  }),
  // 비교 뒤 「어느 지침을 쓰고 싶으세요?」에서 고른 항목. 본문은 담지 않는다.
  compare_decision: z.strictObject({
    choice: z.enum(["keep", "improve", "refine", "new_question"]),
    // 비교 화면만 Codex(AGENTS.md)와 Claude Code(CLAUDE.md)를 고를 수 있다.
    target_service: compareTargetSchema,
  }),
} as const satisfies Record<AnalyticsEventName, z.ZodType>;

const eventEnvelopeSchema = z.strictObject({
  event_name: z.enum(ANALYTICS_EVENT_NAMES),
  occurred_at: isoTime.optional(),
  user_id: uuid.nullable().optional(),
  session_id: uuid,
  job_id: uuid.nullable().optional(),
  props: z.record(z.string(), z.unknown()).default({}),
});

export type ParsedAnalyticsEvent = {
  event_name: AnalyticsEventName;
  occurred_at?: string;
  user_id: string | null;
  session_id: string;
  job_id: string | null;
  props: Record<string, unknown>;
};

type EventValidation =
  | { ok: true; event: ParsedAnalyticsEvent }
  | {
      ok: false;
      error: "unknown_event" | "invalid_envelope" | "invalid_props";
    };

export function isClientEventName(name: string): name is ClientEventName {
  return (CLIENT_EVENT_NAMES as readonly string[]).includes(name);
}

export function isClientWaitClosedAction(action: unknown) {
  return action === "cancelled" || action === "resumed";
}

export function validateAnalyticsEvent(input: unknown): EventValidation {
  const envelope = eventEnvelopeSchema.safeParse(input);
  if (!envelope.success) {
    return { ok: false, error: "invalid_envelope" };
  }

  const name = envelope.data.event_name;
  const schema = EVENT_PROP_SCHEMAS[name];
  const parsedProps = schema.safeParse(envelope.data.props);
  if (!parsedProps.success) {
    return { ok: false, error: "invalid_props" };
  }

  for (const value of Object.values(parsedProps.data)) {
    if (typeof value === "string") {
      const isEnumOrUuidOrTime =
        uuid.safeParse(value).success || isoTime.safeParse(value).success;
      if (!isEnumOrUuidOrTime && value.length > 64) {
        return { ok: false, error: "invalid_props" };
      }
    } else if (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      return { ok: false, error: "invalid_props" };
    }
  }

  return {
    ok: true,
    event: {
      event_name: name,
      occurred_at: envelope.data.occurred_at,
      user_id: envelope.data.user_id ?? null,
      session_id: envelope.data.session_id,
      job_id: envelope.data.job_id ?? null,
      props: parsedProps.data,
    },
  };
}
