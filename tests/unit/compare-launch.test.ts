import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compareLiveEnabled, comparePrivacyUrl } from "@/server/compare/live";

describe("RuleTune 공개 설정", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.invalid");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "public-test-key");
    vi.stubEnv("RULETUNE_COMPARE_ENABLED", "1");
    vi.stubEnv(
      "RULETUNE_PRIVACY_URL",
      "https://ruletune.vercel.app/privacy",
    );
    vi.stubEnv("RULETUNE_PRIVACY_OPERATOR", "");
    vi.stubEnv("RULETUNE_PRIVACY_CONTACT_EMAIL", "");
    vi.stubEnv("RULETUNE_PRIVACY_EFFECTIVE_DATE", "");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("운영에서 내부 처리방침 정보가 미확정이면 비교를 열지 않는다", () => {
    expect(comparePrivacyUrl()).toBeUndefined();
    expect(compareLiveEnabled()).toBe(false);
  });

  it("완성된 내부 처리방침과 활성화 설정이 있으면 운영에서 비교를 연다", () => {
    vi.stubEnv("RULETUNE_PRIVACY_OPERATOR", "운영자");
    vi.stubEnv("RULETUNE_PRIVACY_CONTACT_EMAIL", "privacy@example.com");
    expect(compareLiveEnabled()).toBe(false);
    vi.stubEnv("RULETUNE_PRIVACY_EFFECTIVE_DATE", "2026-11-28");
    expect(compareLiveEnabled()).toBe(true);
    vi.stubEnv("RULETUNE_COMPARE_ENABLED", "0");
    expect(compareLiveEnabled()).toBe(false);
  });

  it("베타는 운영 처리방침 정보 없이도 검증할 수 있다", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("RULETUNE_PRIVACY_URL", "");
    expect(compareLiveEnabled()).toBe(true);
  });
});
