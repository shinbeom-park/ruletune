import { describe, expect, it } from "vitest";

import { validateAnalyticsEvent } from "@/lib/events/schema";

const base = {
  session_id: "11111111-1111-4111-8111-111111111111",
  user_id: null,
  job_id: null,
};

describe("이벤트 속성 허용 목록", () => {
  it("허용된 숫자·열거·불리언만 저장한다", () => {
    const result = validateAnalyticsEvent({
      ...base,
      event_name: "submit_clicked",
      props: {
        screen: "s01",
        is_logged_in: false,
        target_service: "chatgpt",
        original_char_count: 12,
        blocked: false,
        block_reason: "none",
      },
    });
    expect(result.ok).toBe(true);
  });

  it("모르는 키와 자유 문자열은 거부한다", () => {
    expect(
      validateAnalyticsEvent({
        ...base,
        event_name: "submit_clicked",
        props: {
          screen: "s01",
          is_logged_in: false,
          target_service: "chatgpt",
          original_char_count: 12,
          blocked: false,
          block_reason: "none",
          prompt: "비밀 지침",
        },
      }).ok,
    ).toBe(false);
    expect(
      validateAnalyticsEvent({
        ...base,
        event_name: "feedback_applied",
        props: { applied: "직접 입력한 문장" },
      }).ok,
    ).toBe(false);
    expect(
      validateAnalyticsEvent({
        ...base,
        event_name: "not_a_real_event",
        props: {},
      }).ok,
    ).toBe(false);
  });

  it("job_completed 차감은 1만 허용한다", () => {
    expect(
      validateAnalyticsEvent({
        ...base,
        event_name: "job_completed",
        props: {
          result_kind: "changed",
          credit_deducted: 2,
          ai_call_count: 2,
          target_service: "claude",
        },
      }).ok,
    ).toBe(false);
  });
});
