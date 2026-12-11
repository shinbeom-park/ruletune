import { describe, expect, it } from "vitest";
import { COMPARE_QUESTIONS, TARGET_COPY } from "@/components/compare/copy";

describe("비교 화면 문구", () => {
  it("실제 비교 질문은 검색이 필요한 최신 정보나 장소 추천을 묻지 않는다", () => {
    expect(COMPARE_QUESTIONS).toHaveLength(4);
    expect(new Set(COMPARE_QUESTIONS).size).toBe(4);
    for (const question of COMPARE_QUESTIONS) {
      expect(question).not.toMatch(/맛집|최근|개봉|근처|요즘|올해/);
    }
  });

  it("ChatGPT와 Claude 안내 문구를 서비스별로 따로 둔다", () => {
    expect(TARGET_COPY.chatgpt.applySteps.join(" ")).toContain("ChatGPT");
    expect(TARGET_COPY.claude.inputGuide).toContain("Claude");
    expect(TARGET_COPY.claude.inputGuide).not.toContain("ChatGPT");
    expect(TARGET_COPY.claude.applySummary).toBe("Claude에 적용하는 방법");
  });
});
