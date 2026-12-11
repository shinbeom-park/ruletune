import { describe, expect, it } from "vitest";
import { STARTERS } from "@/components/compare/starter";
import { COMPARE_TARGETS } from "@/lib/compare/contract";

describe("추천 지침", () => {
  it("모든 대상에 빈칸 없이 그대로 붙여 넣을 수 있는 지침이 있다", () => {
    for (const target of COMPARE_TARGETS) {
      const { text, why } = STARTERS[target];
      expect(text.trim().length, target).toBeGreaterThan(40);
      expect(text, target).not.toMatch(/_{2,}|\(예:|\[.*?\]/);
      expect(why.length, target).toBeGreaterThanOrEqual(2);
    }
  });

  it("우리 진단이 덜어 내는 표현을 쓰지 않는다", () => {
    for (const target of COMPARE_TARGETS)
      expect(STARTERS[target].text, target).not.toMatch(
        /반드시|절대|무조건|!!|단계별로 생각|깔끔한 코드|최고의 전문가/,
      );
  });

  it("ChatGPT용은 무료 요금제 한도로 알려진 1,500자 안이고 마크다운을 쓰지 않는다", () => {
    expect(STARTERS.chatgpt.text.length).toBeLessThanOrEqual(1_500);
    expect(STARTERS.chatgpt.text).not.toMatch(/^[#-]|\*\*/m);
  });
});
