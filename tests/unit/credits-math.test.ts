import { describe, expect, it } from "vitest";

import {
  creditBalance,
  debitIdempotencyKey,
  getCreditStatus,
  nextCreditDate,
} from "@/lib/credits-math";

describe("이용권", () => {
  it("잔액과 다음 지급일을 한국 시간 말일 규칙으로 계산한다", () => {
    expect(
      creditBalance([
        { delta: 1, reason: "signup", createdAt: "2026-01-31T15:00:00.000Z" },
        {
          delta: -1,
          reason: "job_success_debit",
          createdAt: "2026-01-31T15:00:00.000Z",
        },
      ]),
    ).toBe(0);
    expect(nextCreditDate("2026-01-31T00:00:00.000Z")).toBe("2026-02-28");
  });

  it("첫 차감 뒤에는 대기, 두 번 지급 뒤에는 소진이다", () => {
    const waiting = getCreditStatus([
      { delta: 1, reason: "signup", createdAt: "2026-11-01T00:00:00.000Z" },
      {
        delta: -1,
        reason: "job_success_debit",
        createdAt: "2026-11-20T00:00:00.000Z",
      },
    ]);
    expect(waiting.kind).toBe("waiting");
    const exhausted = getCreditStatus([
      { delta: 1, reason: "signup", createdAt: "2026-01-01T00:00:00.000Z" },
      {
        delta: 1,
        reason: "monthly_renewal",
        createdAt: "2026-02-01T00:00:00.000Z",
      },
      {
        delta: -1,
        reason: "job_success_debit",
        createdAt: "2026-01-10T00:00:00.000Z",
      },
      {
        delta: -1,
        reason: "job_success_debit",
        createdAt: "2026-02-10T00:00:00.000Z",
      },
    ]);
    expect(exhausted.kind).toBe("exhausted");
  });

  it("차감 멱등 키는 작업당 하나다", () => {
    expect(debitIdempotencyKey("job-1")).toBe("debit:job-1");
  });
});
