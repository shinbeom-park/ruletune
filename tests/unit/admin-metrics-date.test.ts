import { describe, expect, it } from "vitest";
import { z } from "zod";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

describe("관리자 지표 날짜", () => {
  it("YYYY-MM-DD만 받는다", () => {
    expect(daySchema.safeParse("2026-11-25").success).toBe(true);
    expect(daySchema.safeParse("2026/11/25").success).toBe(false);
    expect(daySchema.safeParse("yesterday").success).toBe(false);
  });
});
