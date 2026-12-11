import { beforeEach, describe, expect, it } from "vitest";

import { LIMITS } from "@/lib/limits";
import { seoulDayStartUtc } from "@/lib/seoul-day";
import { createMemoryStore, resetMemoryStore } from "@/server/store-memory";

describe("하루 3건 KST", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("삭제된 작업도 세고 시스템 실패만 제외한다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      email: "e@example.com",
    });
    const wait = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const first = await store.createJobChecked({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "a".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      await store.updateJob(first.job.id, {
        status: "deleted",
        deletedAt: new Date().toISOString(),
      });
    }
    const second = await store.createJobChecked({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "b".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    expect(second.ok).toBe(true);
    if (second.ok) {
      await store.updateJob(second.job.id, { status: "completed" });
    }
    const failed = await store.createJob({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "c".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    await store.updateJob(failed.id, {
      systemFailed: true,
      status: "failed",
    });
    const third = await store.createJobChecked({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "d".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    expect(third.ok).toBe(true);
    if (third.ok) {
      await store.updateJob(third.job.id, { status: "completed" });
    }
    const blocked = await store.createJobChecked({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "e".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    expect(blocked.ok).toBe(false);
    expect(await store.countJobsTodayKst(user.authUserId)).toBe(
      LIMITS.maxNewSubmissionsPer24h,
    );
    expect(seoulDayStartUtc().toISOString().endsWith("T15:00:00.000Z")).toBe(
      true,
    );
  });

  it("진행 중 작업이 있으면 in_progress를 반환한다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeef",
      email: "e@example.com",
    });
    const wait = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const first = await store.createJobChecked({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "a".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    expect(first.ok).toBe(true);
    const blocked = await store.createJobChecked({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "b".repeat(12),
      originalCharCount: 12,
      waitExpiresAt: wait,
      questions: [],
    });
    expect(blocked).toEqual({ ok: false, code: "in_progress" });
  });
});
