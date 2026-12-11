import { z } from "zod";

import { LIMITS } from "@/lib/limits";

const instruction = z.string().trim().min(1).max(LIMITS.maxOriginalChars);
const shortText = z.string().trim().min(1).max(LIMITS.maxOtherInputChars);

const priorAnswer = z.string().trim().min(1).max(32_768);

/**
 * 개선본을 붙여 넣을 곳. 이전 클라이언트와 맞추려고 없으면 ChatGPT로 본다.
 * codex는 Codex가 읽는 AGENTS.md, claude_code는 Claude Code가 읽는 CLAUDE.md다(프로젝트 파일).
 * codex_personal과 claude_code_personal은 설정 화면에 적는 개인 지침으로, 모든 프로젝트에 적용된다.
 */
export const COMPARE_TARGETS = [
  "chatgpt",
  "codex",
  "claude",
  "claude_code",
  "codex_personal",
  "claude_code_personal",
] as const;
export const compareTargetSchema = z.enum(COMPARE_TARGETS);
export type CompareTarget = z.infer<typeof compareTargetSchema>;
export const DEFAULT_COMPARE_TARGET: CompareTarget = "chatgpt";

export const compareRequestSchema = z.strictObject({
  requestId: z.uuid(),
  target: compareTargetSchema.optional(),
  originalMasked: instruction,
  improvedMasked: instruction,
  questionMasked: shortText,
  previousAnswers: z
    .strictObject({ existing: priorAnswer, improved: priorAnswer })
    .optional(),
});

/** 진단에서 사용자가 「원문 그대로 두기」로 되살린 문장. 다시 만들 때 그대로 넣는다. */
const keptQuote = z.string().trim().min(1).max(2_000);

export const improveRequestSchema = z.strictObject({
  target: compareTargetSchema.optional(),
  originalMasked: instruction,
  previousMasked: instruction.optional(),
  wishMasked: shortText.optional(),
  keepVerbatim: z.array(keptQuote).max(40).optional(),
});

/** 진단 항목의 성격. 화면에서 묶음과 이름표로 쓴다. */
export const auditKindSchema = z.enum([
  "personal",
  "preference",
  "vague",
  "duplicate",
  "conflict",
  "aggressive",
  "obsolete",
  // 코딩 도구용 파일에서만 쓴다. 지침에는 남기되, 다른 기능에 두면 더 확실히 지켜지는 규칙.
  "relocate",
]);
export const auditActionSchema = z.enum(["keep", "rewrite", "merge", "remove"]);

export type AuditKind = z.infer<typeof auditKindSchema>;
export type AuditAction = z.infer<typeof auditActionSchema>;

export type AuditItem = {
  quote: string;
  kind: AuditKind;
  action: AuditAction;
  after: string | null;
  reason: string;
};

/** 비교해 볼 질문과, 두 답변에서 무엇을 보면 되는지 한 줄. */
export type UpgradeTest = {
  question: string;
  watch: string;
};

export type UpgradeResult = {
  improvedMasked: string;
  summary: string;
  audit: AuditItem[];
  tests: UpgradeTest[];
};

export const compareVerdictSchema = z.enum(["different", "similar"]);
export type CompareVerdict = z.infer<typeof compareVerdictSchema>;

export const compareReceiptSchema = z.strictObject({
  requestId: z.uuid(),
  attemptId: z.uuid(),
});

export const compareResponseSchema = z.strictObject({
  requestId: z.uuid(),
  answers: z.strictObject({
    existing: z.string().trim().min(1),
    improved: z.string().trim().min(1),
  }),
  /** 두 답변에서 실제로 달라진 점. 이전 응답에는 없다. */
  notes: z.array(z.string()).optional(),
  /** 두 답변이 눈에 띄게 다른지. 이전 응답에는 없다. */
  verdict: compareVerdictSchema.optional(),
});

export const compareErrorSchema = z.strictObject({
  error: z.enum([
    "disabled",
    "invalid",
    "unauthenticated",
    "sensitive_input",
    "not_instructions",
    "capacity_closed",
    "turn_limit",
    "budget_temporarily_blocked",
    "budget_hard_stop",
    "conflict",
    "provider_failure",
  ]),
});

export const compareSurveySourceSchema = z.enum([
  "after_copy",
  "after_decision",
  "turn_limit",
]);
export const compareSurveyStarsSchema = z.number().int().min(1).max(5);
const optionalOpinion = z
  .string()
  .trim()
  .max(LIMITS.maxOtherInputChars)
  .optional();

export const compareSurveySchema = z.strictObject({
  source: compareSurveySourceSchema,
  stars: compareSurveyStarsSchema,
  liked: optionalOpinion,
  lacked: optionalOpinion,
  hoped: optionalOpinion,
});

export const compareSurveySubmissionSchema = z.strictObject({
  source: compareSurveySourceSchema,
  stars: compareSurveyStarsSchema,
  opinion: optionalOpinion,
});

export const compareAccountStateSchema = z.strictObject({
  remaining: z.number().int().nonnegative(),
  surveySubmitted: z.boolean(),
  alertsOptIn: z.boolean(),
});

export const compareAlertPreferenceSchema = z.strictObject({
  optIn: z.boolean(),
});

export type CompareRequest = z.infer<typeof compareRequestSchema>;
export type CompareResponse = z.infer<typeof compareResponseSchema>;
export type CompareError = z.infer<typeof compareErrorSchema>;
export type CompareSurvey = z.infer<typeof compareSurveySchema>;
