export const TARGET_SERVICES = [
  { id: "chatgpt", label: "ChatGPT" },
  { id: "claude", label: "Claude" },
  { id: "gemini", label: "Gemini" },
  { id: "grok", label: "Grok" },
] as const;

export type ReadyTargetServiceId = "chatgpt" | "claude";

export type JobStatus =
  | "draft"
  | "queued"
  | "asking"
  | "generating"
  | "completed"
  | "failed"
  | "cancelled"
  | "expired"
  | "deleted";

type QuestionCardKind = "open" | "conflict" | "follow_up" | "delegate";

export type QuestionCard = {
  id: string;
  kind: QuestionCardKind;
  prompt: string;
  reason?: string;
  choices?: readonly string[];
  /** 충돌 카드에만 원문 두 문장 */
  originalSentences?: readonly [string, string];
};
