import { describe, expect, it } from "vitest";

import { validateAnalyticsEvent } from "@/lib/events/schema";

describe("compare_decision 이벤트", () => {
  const base = {
    event_name: "compare_decision",
    session_id: "7d8f2f43-6d0d-4f3c-9c1f-2f4f1b0b8a11",
    job_id: null,
  };

  it("선택지와 서비스만 받는다", () => {
    expect(
      validateAnalyticsEvent({
        ...base,
        props: { choice: "improve", target_service: "claude" },
      }).ok,
    ).toBe(true);
  });

  it("Claude Code(CLAUDE.md) 대상도 받는다", () => {
    expect(
      validateAnalyticsEvent({
        ...base,
        props: { choice: "keep", target_service: "claude_code" },
      }).ok,
    ).toBe(true);
  });

  it("Codex(AGENTS.md) 대상도 받고, 모르는 대상은 거절한다", () => {
    expect(
      validateAnalyticsEvent({
        ...base,
        props: { choice: "improve", target_service: "codex" },
      }).ok,
    ).toBe(true);
    expect(
      validateAnalyticsEvent({
        ...base,
        props: { choice: "improve", target_service: "gemini" },
      }).ok,
    ).toBe(false);
  });

  it("본문 같은 추가 필드는 거절한다", () => {
    expect(
      validateAnalyticsEvent({
        ...base,
        props: {
          choice: "keep",
          target_service: "chatgpt",
          question: "질문 본문",
        },
      }).ok,
    ).toBe(false);
  });
});
