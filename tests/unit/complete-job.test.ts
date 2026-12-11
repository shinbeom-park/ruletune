import { beforeEach, describe, expect, it } from "vitest";

import { LIMITS } from "@/lib/limits";
import { createMemoryStore, resetMemoryStore } from "@/server/store-memory";

describe("생성 정합성", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("같은 작업 begin_generation 동시 2회는 1회만 성공한다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "11111111-1111-4111-8111-111111111111",
      email: "a@example.com",
    });
    const job = await store.createJob({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "질문없음 유지요청",
      originalCharCount: 12,
      waitExpiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      questions: [],
    });
    const [a, b] = await Promise.all([
      store.beginGeneration(job.id, user.authUserId),
      store.beginGeneration(job.id, user.authUserId),
    ]);
    const ok = [a, b].filter(Boolean);
    expect(ok).toHaveLength(1);
    expect(ok[0]?.aiCallCount).toBe(1);
  });

  it("저장 실패 시 차감 행이 없다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "11111111-1111-4111-8111-111111111112",
      email: "a@example.com",
    });
    const job = await store.createJob({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "질문없음",
      originalCharCount: 8,
      waitExpiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      questions: [],
    });
    await store.beginGeneration(job.id, user.authUserId);
    const failed = await store.completeJob({
      jobId: job.id,
      userId: user.authUserId,
      finalMasked: "   ",
      reasonText: "x",
      resultKind: "changed",
      answersJson: {},
    });
    expect(failed.ok).toBe(false);
    const ledger = await store.listLedger(user.authUserId);
    expect(ledger.filter((row) => row.reason === "job_success_debit")).toEqual(
      [],
    );
  });

  it("성공 완료는 차감 1회와 first_success_at을 남긴다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "11111111-1111-4111-8111-111111111113",
      email: "a@example.com",
    });
    const job = await store.createJob({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "질문없음",
      originalCharCount: 8,
      waitExpiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      questions: [],
    });
    await store.beginGeneration(job.id, user.authUserId);
    const done = await store.completeJob({
      jobId: job.id,
      userId: user.authUserId,
      finalMasked: "정리된 지침",
      reasonText: "이유",
      resultKind: "changed",
      answersJson: {},
    });
    expect(done.ok).toBe(true);
    const ledger = await store.listLedger(user.authUserId);
    expect(
      ledger.filter((row) => row.reason === "job_success_debit"),
    ).toHaveLength(1);
    const profile = await store.getProfile(user.authUserId);
    expect(profile?.firstSuccessAt).toBeTruthy();
    expect(LIMITS.maxAiCallsPerJob).toBe(4);
  });

  it("생성 중이 아니거나 삭제된 작업 완료는 conflict이다", async () => {
    const store = createMemoryStore();
    const user = await store.getOrCreateProfile({
      authUserId: "11111111-1111-4111-8111-111111111114",
      email: "a@example.com",
    });
    const job = await store.createJob({
      userId: user.authUserId,
      targetService: "chatgpt",
      originalMasked: "질문없음",
      originalCharCount: 8,
      waitExpiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      questions: [],
    });
    const asking = await store.completeJob({
      jobId: job.id,
      userId: user.authUserId,
      finalMasked: "정리된 지침",
      reasonText: "이유",
      resultKind: "changed",
      answersJson: {},
    });
    expect(asking).toEqual({ ok: false, code: "conflict" });
    await store.beginGeneration(job.id, user.authUserId);
    await store.updateJob(job.id, {
      deletedAt: new Date().toISOString(),
    });
    const deleted = await store.completeJob({
      jobId: job.id,
      userId: user.authUserId,
      finalMasked: "정리된 지침",
      reasonText: "이유",
      resultKind: "changed",
      answersJson: {},
    });
    expect(deleted).toEqual({ ok: false, code: "conflict" });
    const ledger = await store.listLedger(user.authUserId);
    expect(
      ledger.filter((row) => row.reason === "job_success_debit"),
    ).toHaveLength(0);
  });
});
