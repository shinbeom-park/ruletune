import { describe, expect, it } from "vitest";

import { PROVIDER_TIMEOUT_MS } from "@/server/ai/openai";

describe("OpenAI 호출 가드", () => {
  it("타임아웃은 45초다", () => {
    expect(PROVIDER_TIMEOUT_MS).toBe(45_000);
  });
});
