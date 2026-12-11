import { describe, expect, it } from "vitest";

import { evaluateBudget, remainingKrw } from "@/lib/budget-math";
import { LIMITS } from "@/lib/limits";

describe("예산 산술", () => {
  it("한도에서 사용과 예약을 빼 잔여를 만든다", () => {
    expect(remainingKrw(10_000, 8_000, 1_500)).toBe(500);
    expect(remainingKrw(10_000, 9_000, 2_000)).toBe(0);
  });

  it("확정 사용이 한도면 하드 스톱이고, 예약만 모자라면 일시 부족이다", () => {
    const hard = evaluateBudget({
      limitKrw: LIMITS.aiBudgetHardStopKrw,
      spentKrw: LIMITS.aiBudgetHardStopKrw,
      reservedKrw: 0,
      nextReserveKrw: 80,
      hardStopActive: false,
    });
    expect(hard.ok).toBe(false);
    if (!hard.ok) expect(hard.kind).toBe("hard_stop");

    const temp = evaluateBudget({
      limitKrw: LIMITS.aiBudgetHardStopKrw,
      spentKrw: LIMITS.aiBudgetHardStopKrw - 50,
      reservedKrw: 40,
      nextReserveKrw: 80,
      hardStopActive: false,
    });
    expect(temp.ok).toBe(false);
    if (!temp.ok) expect(temp.kind).toBe("temporary");
  });
});
