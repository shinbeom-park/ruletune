import { describe, expect, it } from "vitest";

import { timingSafeEqualString } from "@/lib/timing-safe";

describe("크론 비밀 비교", () => {
  it("같은 문자열만 통과한다", () => {
    expect(timingSafeEqualString("Bearer abc", "Bearer abc")).toBe(true);
    expect(timingSafeEqualString("Bearer abc", "Bearer abd")).toBe(false);
    expect(timingSafeEqualString("short", "longer-secret")).toBe(false);
  });
});
