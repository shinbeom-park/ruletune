import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/compare/route";
import {
  compareResponseSchema,
  compareSurveySchema,
} from "@/lib/compare/contract";
import {
  chargesCompareTurn,
  getCompareTurnStatus,
  shouldShowCompareSurvey,
} from "@/lib/compare/turns";
import { isClientEventName, validateAnalyticsEvent } from "@/lib/events/schema";
import { LIMITS } from "@/lib/limits";

const requestId = "11111111-1111-4111-8111-111111111111";
const input = {
  requestId,
  originalMasked: "기존 지침 예시",
  improvedMasked: "개선 지침 예시",
  questionMasked: "비교할 질문 예시",
};

function post(body: string) {
  return POST(
    new Request("http://localhost/api/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    }),
  );
}

describe("비교기 목 API", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOW_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("두 답을 반환하고 전송한 본문을 되돌려주지 않는다", async () => {
    const response = await post(JSON.stringify(input));
    expect(response.status).toBe(200);
    const body = await response.text();
    const result = compareResponseSchema.parse(JSON.parse(body));
    expect(result.requestId).toBe(requestId);
    expect(result.answers.existing).not.toBe(result.answers.improved);
    for (const value of [
      input.originalMasked,
      input.improvedMasked,
      input.questionMasked,
    ]) {
      expect(body).not.toContain(value);
    }
  });

  it.each([
    "{",
    JSON.stringify({ ...input, requestId: "invalid" }),
    JSON.stringify({ ...input, improvedMasked: " " }),
    JSON.stringify({
      ...input,
      questionMasked: "가".repeat(LIMITS.maxOtherInputChars + 1),
    }),
    JSON.stringify({ ...input, privacyConfirmation: true }),
  ])("잘못된 요청을 거부한다", async (body) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "invalid" });
  });

  it("운영 배포에서는 목 플래그를 켜도 비활성이다", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const response = await post(JSON.stringify(input));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "disabled" });
  });

  it("목 플래그가 없으면 비활성이다", async () => {
    vi.stubEnv("ALLOW_MOCK", undefined);
    expect((await post(JSON.stringify(input))).status).toBe(404);
  });
});

describe("비교 턴과 설문 계약", () => {
  it("양쪽 답변이 표시된 경우에만 턴을 차감한다", () => {
    expect(chargesCompareTurn("both_answers_displayed")).toBe(true);
    for (const outcome of [
      "improved",
      "refined",
      "failed",
      "cancelled",
    ] as const) {
      expect(chargesCompareTurn(outcome)).toBe(false);
    }
  });

  it("첫 설문 제출은 기본 턴을 다 쓰기 전에도 한도를 올린다", () => {
    expect(getCompareTurnStatus(1, false)).toEqual({
      used: 1,
      allowance: 3,
      remaining: 2,
    });
    expect(getCompareTurnStatus(1, true)).toEqual({
      used: 1,
      allowance: 8,
      remaining: 7,
    });
    expect(getCompareTurnStatus(3, true).remaining).toBe(5);
    expect(getCompareTurnStatus(8, true).remaining).toBe(0);
  });

  it("지침 선택·복사 직후 또는 기본 턴 소진 시 미제출 설문을 보여준다", () => {
    expect(shouldShowCompareSurvey("after_decision", 1, false)).toBe(true);
    expect(shouldShowCompareSurvey("after_copy", 0, false)).toBe(true);
    expect(shouldShowCompareSurvey("turn_limit", 2, false)).toBe(false);
    expect(shouldShowCompareSurvey("turn_limit", 3, false)).toBe(true);
    expect(shouldShowCompareSurvey("after_copy", 1, true)).toBe(false);
    expect(shouldShowCompareSurvey("turn_limit", 8, true)).toBe(false);
  });

  it("별점만 있는 설문을 허용하고 유효 범위를 검증한다", () => {
    expect(
      compareSurveySchema.safeParse({ source: "after_copy", stars: 5 }).success,
    ).toBe(true);
    expect(
      compareSurveySchema.safeParse({ source: "after_copy", stars: 6 }).success,
    ).toBe(false);
  });

  it("설문 분석 이벤트에는 제출 여부를 집계할 정보만 허용한다", () => {
    const event = {
      event_name: "compare_survey_submitted",
      session_id: requestId,
      props: { stars: 5, source: "after_copy", has_opinion: true },
    };
    expect(validateAnalyticsEvent(event).ok).toBe(true);
    expect(isClientEventName(event.event_name)).toBe(false);
    expect(
      validateAnalyticsEvent({
        ...event,
        props: { ...event.props, liked: "사용자가 작성한 의견" },
      }).ok,
    ).toBe(false);
  });
});
