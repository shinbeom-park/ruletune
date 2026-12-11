import { beforeEach, describe, expect, it } from "vitest";

import { debitIdempotencyKey } from "@/lib/credits-math";
import { createMemoryStore, resetMemoryStore } from "@/server/store-memory";

describe("완료 차감 멱등", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("같은 작업 차감 키는 한 번만 원장에 남는다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "user-1",
      email: "a@example.com",
    });
    const key = debitIdempotencyKey("job-1");
    const first = await store.insertLedger({
      userId: user.authUserId,
      delta: -1,
      reason: "job_success_debit",
      jobId: "job-1",
      idempotencyKey: key,
    });
    const second = await store.insertLedger({
      userId: user.authUserId,
      delta: -1,
      reason: "job_success_debit",
      jobId: "job-1",
      idempotencyKey: key,
    });
    expect(first.inserted).toBe(true);
    expect(second.inserted).toBe(false);
    expect(second.row.id).toBe(first.row.id);
    const rows = await store.listLedger(user.authUserId);
    expect(
      rows.filter((row) => row.reason === "job_success_debit"),
    ).toHaveLength(1);
  });
});
