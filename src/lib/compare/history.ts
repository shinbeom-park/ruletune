import { z } from "zod";

import { COMPARE_TARGETS } from "@/lib/compare/contract";

const change = z.object({
  kind: z.enum(["del", "mod", "add"]),
  before: z.string().nullable(),
  after: z.string().nullable(),
  reason: z.string(),
});
const auditItem = z.object({
  quote: z.string(),
  kind: z.enum([
    "personal",
    "preference",
    "vague",
    "duplicate",
    "conflict",
    "aggressive",
    "obsolete",
    "relocate",
  ]),
  action: z.enum(["keep", "rewrite", "merge", "remove"]),
  after: z.string().nullable(),
  reason: z.string(),
});
// 진단(audit)이 생기기 전 대화에는 changes만 있다. 둘 다 없어도 연다.
const improvement = z.object({
  improvedMasked: z.string(),
  changes: z.array(change).optional(),
  summary: z.string().optional(),
  audit: z.array(auditItem).optional(),
  // 이전 기록은 질문 글자만 있다. 새 기록은 「볼 점」이 함께 있는 tests를 쓴다.
  testQuestions: z.array(z.string()).optional(),
  tests: z
    .array(z.object({ question: z.string(), watch: z.string() }))
    .optional(),
});
const round = z.object({
  requestId: z.string(),
  attemptId: z.string(),
  answers: z.object({ existing: z.string(), improved: z.string() }),
  changes: z.array(change).optional(),
  preferences: z.array(z.string()),
  notes: z.array(z.string()).optional(),
  verdict: z.enum(["different", "similar"]).optional(),
  /** 이 비교에 쓴 질문의 「볼 점」. 직접 적은 질문에는 없다. */
  watch: z.string().optional(),
});
const baseEntry = z.object({ id: z.string(), input: z.string() });
const entry = z.discriminatedUnion("type", [
  baseEntry.extend({ type: z.literal("comparison"), round }),
  baseEntry.extend({ type: z.literal("revision"), improvement }),
]);
const snapshot = z.object({
  id: z.string(),
  // 이전에 저장한 대화에는 없다. 없으면 ChatGPT 대화로 연다.
  target: z.enum(COMPARE_TARGETS).optional(),
  savedAt: z.number().int().min(0).max(8_640_000_000_000_000),
  original: z.string(),
  wish: z.string(),
  firstImprovement: improvement.nullable(),
  thread: z.array(entry),
});

export type ConversationSnapshot = z.infer<typeof snapshot>;
export type Improvement = z.infer<typeof improvement>;
export type Round = z.infer<typeof round>;

const prefix = "ruletune:conversations:v1:";

const changeEvent = "ruletune-history-changed";

export function conversationStorageSnapshot(key: string | undefined) {
  if (!key) return "[]";
  try {
    return localStorage.getItem(prefix + key) ?? "[]";
  } catch {
    return "[]";
  }
}

export function subscribeConversations(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

export function parseConversations(stored: string): ConversationSnapshot[] {
  try {
    const raw: unknown = JSON.parse(stored);
    if (!Array.isArray(raw)) return [];
    return raw
      .flatMap((item) => {
        const checked = snapshot.safeParse(item);
        return checked.success ? [checked.data] : [];
      })
      .slice(0, 10);
  } catch {
    return [];
  }
}

export function saveConversation(key: string, value: ConversationSnapshot) {
  try {
    const previous = parseConversations(
      conversationStorageSnapshot(key),
    ).filter(({ id }) => id !== value.id);
    const safe = snapshot.parse(value);
    localStorage.setItem(
      prefix + key,
      JSON.stringify([safe, ...previous].slice(0, 10)),
    );
    window.dispatchEvent(new Event(changeEvent));
  } catch {
    // Unavailable or full browser storage does not interrupt a conversation.
  }
}

export function removeConversation(key: string, id: string) {
  try {
    const kept = parseConversations(conversationStorageSnapshot(key)).filter(
      (item) => item.id !== id,
    );
    localStorage.setItem(prefix + key, JSON.stringify(kept));
    window.dispatchEvent(new Event(changeEvent));
  } catch {
    // Unavailable browser storage does not interrupt a conversation.
  }
}
