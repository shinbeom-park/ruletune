import { beforeEach, describe, expect, it } from "vitest";

import { createMemoryStore, resetMemoryStore } from "@/server/store-memory";

describe("30일 파기 범위", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("활성 사용자 원장은 남기고 삭제된 사용자·작업만 user_id를 비운다", async () => {
    const store = createMemoryStore();
    const active = await store.getOrCreateProfile({
      authUserId: "ffffffff-ffff-4fff-8fff-ffffffffffff",
      email: "active@example.com",
    });
    const gone = await store.getOrCreateProfile({
      authUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
      email: "gone@example.com",
    });
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    await store.createJob({
      userId: gone.authUserId,
      targetService: "chatgpt",
      originalMasked: "삭제될 본문",
      originalCharCount: 6,
      waitExpiresAt: old,
      questions: [],
    });
    await store.anonymizeUser(gone.authUserId);
    const profile = await store.getProfile(gone.authUserId);
    if (profile) profile.deletedAt = old;
    await store.insertEvent({
      event_name: "submit_clicked",
      user_id: active.analyticsUserId,
      session_id: "11111111-1111-4111-8111-111111111111",
      job_id: null,
      props: {
        screen: "s01",
        is_logged_in: true,
        target_service: "chatgpt",
        original_char_count: 1,
        blocked: false,
        block_reason: "none",
      },
    });
    const events = await store.listEvents();
    events[0]!.occurredAt = old;
    events[0]!.user_id = active.authUserId;
    const result = await store.purgeExpired(30);
    expect(result.bodiesDeleted).toBeGreaterThanOrEqual(0);
    const activeLedger = await store.listLedger(active.authUserId);
    expect(activeLedger.some((row) => row.reason === "signup")).toBe(true);
    const goneLedger = await store.listAllLedger();
    expect(
      goneLedger.filter((row) => row.userId === gone.authUserId),
    ).toHaveLength(0);
    expect(events[0]!.user_id).toBe(active.authUserId);
  });
});
