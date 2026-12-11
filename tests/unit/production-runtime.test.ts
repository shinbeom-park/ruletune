import { afterEach, describe, expect, it, vi } from "vitest";

import { isProductionRuntime } from "@/lib/runtime";

describe("운영 목 금지", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("VERCEL_ENV=production이면 ALLOW_MOCK을 무시한다", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ALLOW_MOCK", "1");
    expect(isProductionRuntime()).toBe(true);
  });

  it("NODE_ENV=production이고 ALLOW_MOCK=1이면 목을 연다", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOW_MOCK", "1");
    expect(isProductionRuntime()).toBe(false);
  });

  it("NODE_ENV=production이고 ALLOW_MOCK이 없으면 막는다", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ALLOW_MOCK", "");
    expect(isProductionRuntime()).toBe(true);
  });
});
