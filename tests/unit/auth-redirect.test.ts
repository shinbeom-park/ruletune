import { afterEach, describe, expect, it, vi } from "vitest";

import {
  RULETUNE_ORIGIN,
  allowedRequestOrigin,
  browserAuthOrigin,
  safeNextPath,
} from "@/lib/auth-redirect";

describe("auth callback next", () => {
  it("슬래시로 시작하고 //나 \\로 시작하지 않을 때만 허용한다", () => {
    expect(safeNextPath("/compare")).toBe("/compare");
    expect(safeNextPath("/account?tab=1")).toBe("/account?tab=1");
    expect(safeNextPath("//evil.example")).toBe("/compare");
    expect(safeNextPath("\\evil")).toBe("/compare");
    expect(safeNextPath("https://evil.example")).toBe("/compare");
    expect(safeNextPath(null)).toBe("/compare");
    expect(safeNextPath("/\\evil.com")).toBe("/compare");
    expect(safeNextPath("/%5Cevil.com")).toBe("/compare");
    expect(safeNextPath("/\t/evil.com")).toBe("/compare");
  });
});

describe("로그인 복귀 주소", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("프리뷰 호스트는 그 주소로 돌아오고 다른 호스트는 운영 주소로 고정한다", () => {
    vi.stubEnv("NEXT_PUBLIC_PREVIEW_HOST_SUFFIX", "preview.example.test");
    const preview = "https://ruletune-branch-preview.example.test";
    expect(browserAuthOrigin(`${preview}/compare`)).toBe(preview);
    expect(
      browserAuthOrigin(`https://other-domain.${new URL(preview).hostname}`),
    ).toBe(RULETUNE_ORIGIN);
    expect(browserAuthOrigin(`${preview}.example.com`)).toBe(RULETUNE_ORIGIN);
    vi.stubEnv("NEXT_PUBLIC_PREVIEW_HOST_SUFFIX", "");
    expect(browserAuthOrigin(preview)).toBe(RULETUNE_ORIGIN);
    expect(browserAuthOrigin("http://localhost:3000")).toBe(
      "http://localhost:3000",
    );
    expect(browserAuthOrigin("https://evil.example")).toBe(RULETUNE_ORIGIN);
    expect(browserAuthOrigin("https://ruletune.vercel.app")).toBe(
      RULETUNE_ORIGIN,
    );
    expect(browserAuthOrigin("https://ruletune.vercel.app/compare")).toBe(
      "https://ruletune.vercel.app",
    );
    expect(
      allowedRequestOrigin({
        url: "https://ruletune.vercel.app/api/auth/callback",
        headers: new Headers({ "x-forwarded-host": "ruletune.vercel.app" }),
      }),
    ).toBe("https://ruletune.vercel.app");
    expect(browserAuthOrigin("https://ruletune.vercel.app.example.org")).toBe(
      RULETUNE_ORIGIN,
    );
  });

  it("콜백은 허용된 요청 호스트만 쓰고 열린 리다이렉트는 막는다", () => {
    vi.stubEnv("NEXT_PUBLIC_PREVIEW_HOST_SUFFIX", "preview.example.test");
    const preview = "ruletune-branch-preview.example.test";
    expect(
      allowedRequestOrigin({
        url: "https://evil.example/api/auth/callback?next=https://evil.example",
        headers: {
          get(name: string) {
            if (name === "x-forwarded-host") return "evil.example";
            if (name === "host") return preview;
            return null;
          },
        },
      }),
    ).toBe(`https://${preview}`);
    expect(
      allowedRequestOrigin({
        url: "https://evil.example/api/auth/callback",
        headers: {
          get(name: string) {
            if (name === "x-forwarded-host") return "evil.example";
            if (name === "host") return "evil.example";
            return null;
          },
        },
      }),
    ).toBe(RULETUNE_ORIGIN);
    expect(
      allowedRequestOrigin({
        url: "http://localhost:3000/api/auth/callback",
        headers: {
          get(name: string) {
            if (name === "x-forwarded-proto") return "http";
            if (name === "host") return "localhost:3000";
            return null;
          },
        },
      }),
    ).toBe("http://localhost:3000");
    expect(
      allowedRequestOrigin({
        url: "https://ruletune.vercel.app/api/auth/callback",
        headers: {
          get(name: string) {
            if (name === "x-forwarded-host") return "localhost";
            if (name === "x-forwarded-proto") return "http";
            return null;
          },
        },
      }),
    ).toBe(RULETUNE_ORIGIN);
  });
});
