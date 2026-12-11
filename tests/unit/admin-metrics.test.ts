import { describe, expect, it } from "vitest";

import {
  countDecisions,
  countStars,
  fillDays,
  formatRate,
  funnelSteps,
  groupComparisons,
  improveChoiceRate,
  rate,
  starsAverage,
} from "@/lib/admin-metrics";

describe("관리자 대시보드 계산", () => {
  it("분모가 0이면 비율을 만들지 않고 「—」로 보인다", () => {
    expect(rate(0, 0)).toBeNull();
    expect(formatRate(rate(0, 0))).toBe("—");
    expect(formatRate(rate(0, 4))).toBe("0%");
    expect(formatRate(rate(1, 3))).toBe("33%");
  });

  it("이용 단계는 가입 대비와 앞 단계 대비 비율을 같이 낸다", () => {
    const steps = funnelSteps({
      joined: 10,
      submitted: 8,
      compared: 5,
      copied: 2,
      alerts: 1,
      ratings: 0,
      average: null,
    });
    expect(steps.map((step) => step.count)).toEqual([10, 8, 5, 2]);
    expect(steps[0].fromPrevious).toBeNull();
    expect(steps[3].ofTop).toBe(0.2);
    expect(steps[3].fromPrevious).toBe(0.4);
  });

  it("개선 지침 선택률은 유지와 개선만 분모로 쓴다", () => {
    expect(
      improveChoiceRate({ keep: 1, improve: 3, refine: 5, new_question: 2 }),
    ).toBe(0.75);
    expect(
      improveChoiceRate({ keep: 0, improve: 0, refine: 2, new_question: 0 }),
    ).toBeNull();
  });

  it("빈 날짜를 0으로 채우고 서울 날짜로 묶는다", () => {
    const grouped = groupComparisons([
      { user_id: "a", finalized_at: "2026-11-30T15:30:00Z" },
      { user_id: "a", finalized_at: "2026-11-30T16:00:00Z" },
      { user_id: "b", finalized_at: "2026-11-30T10:00:00Z" },
    ]);
    expect(grouped).toEqual([
      { day: "2026-11-30", comparisons: 1, users: 1 },
      { day: "2026-12-01", comparisons: 2, users: 1 },
    ]);
    const filled = fillDays("2026-11-29", "2026-12-01", grouped);
    expect(filled.map((row) => row.comparisons)).toEqual([0, 1, 2]);
  });

  it("선택 이벤트와 별점을 세고 평균을 낸다", () => {
    expect(
      countDecisions([
        { props: { choice: "improve" } },
        { props: { choice: "keep" } },
        { props: { choice: "unknown" } },
        { props: null },
      ]),
    ).toEqual({ keep: 1, improve: 1, refine: 0, new_question: 0 });
    const stars = countStars([{ stars: 5 }, { stars: 4 }, { stars: 7 }]);
    expect(stars).toEqual([0, 0, 0, 1, 1]);
    expect(starsAverage(stars)).toBe(4.5);
    expect(starsAverage([0, 0, 0, 0, 0])).toBeNull();
  });
});
