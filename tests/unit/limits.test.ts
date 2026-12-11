import { describe, expect, it } from "vitest";
import { LIMITS } from "@/lib/limits";
import { TARGET_SERVICES } from "@/lib/types";

describe("LIMITS", () => {
  it("원문 상한을 12,000자로 둔다", () => {
    expect(LIMITS.maxOriginalChars).toBe(12_000);
  });

  it("작업당 AI 호출 한도가 분석+최종·보충·재시도와 같다", () => {
    const { analysisAndFinal, followUpExplanation, retry } = LIMITS.aiCalls;
    expect(analysisAndFinal + followUpExplanation + retry).toBe(
      LIMITS.maxAiCallsPerJob,
    );
  });

  it("베타 이용권 한도는 2회다", () => {
    expect(LIMITS.credits.betaMaxTotal).toBe(2);
  });
});

describe("TARGET_SERVICES", () => {
  it("ChatGPT·Claude·Gemini·Grok 네 가지를 제공한다", () => {
    expect(TARGET_SERVICES.map((service) => service.id)).toEqual([
      "chatgpt",
      "claude",
      "gemini",
      "grok",
    ]);
  });
});
