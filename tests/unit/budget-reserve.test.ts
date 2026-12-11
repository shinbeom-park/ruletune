import { beforeEach, describe, expect, it } from "vitest";

import { minCallEstimateKrw } from "@/lib/budget-math";
import { createMemoryStore, resetMemoryStore } from "@/server/store-memory";

describe("예산 RPC 메모리 구현", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("held=0이고 잔여가 최소 추정보다 작으면 하드 스톱이다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "12121212-1212-4121-8121-121212121212",
      email: "b@example.com",
    });
    await store.setHardStop("cap_reached");
    const denied = await store.reserveBudget({
      jobId: "13131313-1313-4131-8131-131313131313",
      userId: user.authUserId,
      callKind: "analysis",
      estimateKrw: 80,
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.kind).toBe("hard_stop");
  });

  it("정산 후 한도에 닿으면 하드 스톱을 켠다", async () => {
    const store = createMemoryStore();
    const view = await store.getBudgetView();
    const reserved = await store.reserveBudget({
      jobId: "14141414-1414-4141-8141-141414141414",
      userId: "15151515-1515-4151-8151-151515151515",
      callKind: "generate",
      estimateKrw: view.limitKrw,
    });
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;
    await store.settleBudget(reserved.reservationId, view.limitKrw, true);
    const next = await store.getBudgetView();
    expect(next.hardStopActive).toBe(true);
    expect(next.spentKrw).toBe(view.limitKrw);
    expect(minCallEstimateKrw()).toBe(60);
  });
});
