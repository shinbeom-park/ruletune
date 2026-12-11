import { describe, expect, it } from "vitest";

import {
  getCreditStatus,
  nextCreditDate,
  renewalIdempotencyKey,
} from "@/lib/credits-math";

describe("첫 성공일과 월 갱신", () => {
  it("getCreditStatus는 first_success_at을 쓴다", () => {
    const waiting = getCreditStatus(
      [
        { delta: 1, reason: "signup", createdAt: "2026-01-01T00:00:00.000Z" },
        {
          delta: -1,
          reason: "job_success_debit",
          createdAt: "2026-11-01T00:00:00.000Z",
        },
      ],
      "2026-11-20T00:00:00.000Z",
    );
    expect(waiting.kind).toBe("waiting");
    if (waiting.kind === "waiting") {
      expect(waiting.nextDate).toBe(nextCreditDate("2026-11-20T00:00:00.000Z"));
    }
  });

  it("갱신 멱등 키는 renewal:user:date 이다", () => {
    expect(renewalIdempotencyKey("user-1", "2026-12-20")).toBe(
      "renewal:user-1:2026-12-20",
    );
  });
});
