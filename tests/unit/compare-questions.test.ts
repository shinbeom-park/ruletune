import { describe, expect, it } from "vitest";
import { COMPARE_QUESTIONS } from "@/components/compare/copy";
import { CHAT_QUESTION_POOL } from "@/lib/compare/questions";

describe("채팅 비교 질문 목록", () => {
  it("한눈에 고를 수 있게 짧고 겹치지 않는다", () => {
    expect(new Set(CHAT_QUESTION_POOL).size).toBe(CHAT_QUESTION_POOL.length);
    for (const question of CHAT_QUESTION_POOL)
      expect(question.length, question).toBeLessThanOrEqual(40);
  });

  it("업무, 불쾌한 주제, 억지 비교를 넣지 않는다", () => {
    for (const question of CHAT_QUESTION_POOL)
      expect(question, question).not.toMatch(
        /회의|팀|업무|상사|보고서|이직|냄새|쉰내|곰팡이|벌레|얼룩|아파|병|중 뭐가|어느 쪽|문자/,
      );
  });

  it("질문을 만들지 못했을 때 쓰는 기본 질문도 같은 목록에서 고른다", () => {
    for (const question of COMPARE_QUESTIONS)
      expect(CHAT_QUESTION_POOL).toContain(question);
  });
});
