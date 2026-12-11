import { minCallEstimateKrw } from "@/lib/budget-math";
import { debitIdempotencyKey } from "@/lib/credits-math";
import { LIMITS } from "@/lib/limits";
import { getBudgetLimitKrw } from "@/lib/env";
import { isSameSeoulDay, seoulDayStartUtc } from "@/lib/seoul-day";
import type {
  BudgetStateRecord,
  EventRecord,
  JobRecord,
  LaunchAlertRecord,
  LedgerRecord,
  ReservationRecord,
  SessionUser,
  Store,
} from "@/server/types";

function nowIso() {
  return new Date().toISOString();
}

function id() {
  return crypto.randomUUID();
}

const globalStore = globalThis as typeof globalThis & {
  __ruletuneStore?: MemoryState;
  __ruletuneLock?: Promise<unknown>;
};

type MemoryState = {
  profiles: Map<string, SessionUser>;
  jobs: Map<string, JobRecord>;
  ledger: LedgerRecord[];
  reservations: ReservationRecord[];
  events: EventRecord[];
  alerts: LaunchAlertRecord[];
  budget: BudgetStateRecord;
};

function createState(): MemoryState {
  return {
    profiles: new Map(),
    jobs: new Map(),
    ledger: [],
    reservations: [],
    events: [],
    alerts: [],
    budget: {
      hardStopActive: false,
      hardStopAt: null,
      hardStopReason: null,
      limitKrw: getBudgetLimitKrw(LIMITS.aiBudgetHardStopKrw),
    },
  };
}

export function resetMemoryStore() {
  globalStore.__ruletuneStore = createState();
  globalStore.__ruletuneLock = Promise.resolve();
}

function state(): MemoryState {
  if (!globalStore.__ruletuneStore) {
    globalStore.__ruletuneStore = createState();
  }
  return globalStore.__ruletuneStore;
}

function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const prev = globalStore.__ruletuneLock ?? Promise.resolve();
  const run = prev.then(fn, fn);
  globalStore.__ruletuneLock = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function cloneJob(job: JobRecord): JobRecord {
  return {
    ...job,
    questions: [...job.questions],
  };
}

function snapshotSums() {
  const spentKrw = state()
    .reservations.filter((row) => row.status === "captured")
    .reduce((sum, row) => sum + row.spentKrw, 0);
  const reservedKrw = state()
    .reservations.filter((row) => row.status === "held")
    .reduce((sum, row) => sum + row.reservedKrw, 0);
  const limitKrw = state().budget.limitKrw;
  const remainingKrw = Math.max(limitKrw - spentKrw - reservedKrw, 0);
  return {
    limitKrw,
    spentKrw,
    reservedKrw,
    remainingKrw,
    hardStopActive: state().budget.hardStopActive || spentKrw >= limitKrw,
  };
}

function makeJob(input: {
  userId: string;
  targetService: JobRecord["targetService"];
  originalMasked: string;
  originalCharCount: number;
  waitExpiresAt: string;
  questions: JobRecord["questions"];
}): JobRecord {
  const createdAt = nowIso();
  return {
    id: id(),
    userId: input.userId,
    targetService: input.targetService,
    status: "asking",
    originalCharCount: input.originalCharCount,
    aiCallCount: 0,
    waitExpiresAt: input.waitExpiresAt,
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    originalMasked: input.originalMasked,
    answersJson: {},
    questions: input.questions,
    finalMasked: null,
    reasonText: null,
    resultKind: null,
    systemFailed: false,
  };
}

function insertJob(job: JobRecord) {
  state().jobs.set(job.id, job);
  return cloneJob(job);
}

export function createMemoryStore(): Store {
  return {
    async getOrCreateProfile(user) {
      return withLock(() => {
        const existing = state().profiles.get(user.authUserId);
        if (existing) {
          existing.email = user.email;
          return existing;
        }
        const created: SessionUser = {
          authUserId: user.authUserId,
          email: user.email,
          analyticsUserId: crypto.randomUUID(),
          firstSuccessAt: null,
          deletedAt: null,
        };
        state().profiles.set(user.authUserId, created);
        const alreadyGranted = state().ledger.some(
          (row) => row.userId === user.authUserId && row.reason === "signup",
        );
        if (!alreadyGranted) {
          state().ledger.push({
            id: id(),
            userId: user.authUserId,
            delta: LIMITS.credits.signupGrant,
            reason: "signup",
            jobId: null,
            idempotencyKey: `signup:${user.authUserId}`,
            createdAt: nowIso(),
          });
        }
        return created;
      });
    },

    async getProfile(userId) {
      return state().profiles.get(userId) ?? null;
    },

    async recordFirstSuccess(userId) {
      const profile = state().profiles.get(userId);
      if (profile && !profile.firstSuccessAt) {
        profile.firstSuccessAt = nowIso();
      }
    },

    async getJob(jobId) {
      const job = state().jobs.get(jobId);
      return job ? cloneJob(job) : null;
    },

    async listJobs(userId) {
      return [...state().jobs.values()]
        .filter((job) => job.userId === userId && !job.deletedAt)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(cloneJob);
    },

    async createJob(input) {
      return withLock(() => insertJob(makeJob(input)));
    },

    async createJobChecked(input) {
      return withLock(() => {
        const now = Date.now();
        const inProgress = [...state().jobs.values()].filter(
          (job) =>
            job.userId === input.userId &&
            !job.deletedAt &&
            (job.status === "asking" ||
              job.status === "queued" ||
              job.status === "generating") &&
            job.waitExpiresAt !== null &&
            new Date(job.waitExpiresAt).getTime() > now,
        ).length;
        if (inProgress >= 1) {
          return { ok: false as const, code: "in_progress" as const };
        }
        const today = seoulDayStartUtc().toISOString();
        const count = [...state().jobs.values()].filter(
          (job) =>
            job.userId === input.userId &&
            job.createdAt >= today &&
            isSameSeoulDay(job.createdAt) &&
            !job.systemFailed,
        ).length;
        if (count >= LIMITS.maxNewSubmissionsPer24h) {
          return { ok: false as const, code: "daily_cap" as const };
        }
        return { ok: true as const, job: insertJob(makeJob(input)) };
      });
    },

    async updateJob(jobId, patch) {
      return withLock(() => {
        const job = state().jobs.get(jobId);
        if (!job) return null;
        const next: JobRecord = {
          ...job,
          ...patch,
          updatedAt: patch.updatedAt ?? nowIso(),
        };
        state().jobs.set(jobId, next);
        return cloneJob(next);
      });
    },

    async countJobsSince(userId, sinceIso) {
      return [...state().jobs.values()].filter(
        (job) =>
          job.userId === userId &&
          job.createdAt >= sinceIso &&
          !job.systemFailed,
      ).length;
    },

    async countJobsTodayKst(userId, now = new Date()) {
      const start = seoulDayStartUtc(now).toISOString();
      return [...state().jobs.values()].filter(
        (job) =>
          job.userId === userId &&
          job.createdAt >= start &&
          isSameSeoulDay(job.createdAt, now) &&
          !job.systemFailed,
      ).length;
    },

    async countInProgress(userId) {
      const now = Date.now();
      return [...state().jobs.values()].filter(
        (job) =>
          job.userId === userId &&
          !job.deletedAt &&
          (job.status === "asking" ||
            job.status === "queued" ||
            job.status === "generating") &&
          job.waitExpiresAt !== null &&
          new Date(job.waitExpiresAt).getTime() > now,
      ).length;
    },

    async beginGeneration(jobId, userId, calls = 1) {
      return withLock(() => {
        const job = state().jobs.get(jobId);
        if (!job || job.userId !== userId) return null;
        if (job.status !== "asking" && job.status !== "failed") return null;
        if (calls < 1) return null;
        if (job.aiCallCount + calls > LIMITS.maxAiCallsPerJob) return null;
        if (job.deletedAt) return null;
        if (
          !job.waitExpiresAt ||
          new Date(job.waitExpiresAt).getTime() <= Date.now()
        ) {
          return null;
        }
        job.status = "generating";
        job.aiCallCount += calls;
        job.updatedAt = nowIso();
        return cloneJob(job);
      });
    },

    async completeJob(input) {
      return withLock(() => {
        const jobsBackup = new Map(
          [...state().jobs.entries()].map(([key, job]) => [key, { ...job }]),
        );
        const ledgerBackup = state().ledger.map((row) => ({ ...row }));
        const profilesBackup = new Map(
          [...state().profiles.entries()].map(([key, profile]) => [
            key,
            { ...profile },
          ]),
        );
        try {
          const job = state().jobs.get(input.jobId);
          if (
            !job ||
            job.userId !== input.userId ||
            job.status !== "generating" ||
            job.deletedAt
          ) {
            return { ok: false as const, code: "conflict" as const };
          }
          if (!input.finalMasked.trim()) {
            throw new Error("save_failed");
          }
          const balance = state()
            .ledger.filter((row) => row.userId === input.userId)
            .reduce((sum, row) => sum + row.delta, 0);
          if (balance <= 0) {
            return { ok: false as const, code: "no_credit" as const };
          }
          const key = debitIdempotencyKey(input.jobId);
          if (!state().ledger.some((row) => row.idempotencyKey === key)) {
            state().ledger.push({
              id: id(),
              userId: input.userId,
              delta: -1,
              reason: "job_success_debit",
              jobId: input.jobId,
              idempotencyKey: key,
              createdAt: nowIso(),
            });
          }
          job.status = "completed";
          job.finalMasked = input.finalMasked;
          job.reasonText = input.reasonText;
          job.resultKind = input.resultKind;
          job.answersJson = input.answersJson;
          job.updatedAt = nowIso();
          const profile = state().profiles.get(input.userId);
          if (profile && !profile.firstSuccessAt) {
            profile.firstSuccessAt = nowIso();
          }
          const remaining = state()
            .ledger.filter((row) => row.userId === input.userId)
            .reduce((sum, row) => sum + row.delta, 0);
          return { ok: true as const, job: cloneJob(job), remaining };
        } catch {
          state().jobs = jobsBackup;
          state().ledger = ledgerBackup;
          state().profiles = profilesBackup;
          return { ok: false as const, code: "save_failed" as const };
        }
      });
    },

    async listLedger(userId) {
      return state().ledger.filter((row) => row.userId === userId);
    },

    async listAllLedger() {
      return [...state().ledger];
    },

    async insertLedger(row) {
      return withLock(() => {
        if (row.idempotencyKey) {
          const existing = state().ledger.find(
            (item) => item.idempotencyKey === row.idempotencyKey,
          );
          if (existing) return { inserted: false, row: existing };
        }
        const created: LedgerRecord = {
          ...row,
          id: id(),
          createdAt: nowIso(),
        };
        state().ledger.push(created);
        return { inserted: true, row: created };
      });
    },

    async listReservations() {
      return state().reservations;
    },

    async listHeldReservationsForJob(jobId) {
      return state().reservations.filter(
        (row) => row.jobId === jobId && row.status === "held",
      );
    },

    async insertReservation(row) {
      return withLock(() => {
        const created: ReservationRecord = {
          ...row,
          id: id(),
          createdAt: nowIso(),
          settledAt: null,
        };
        state().reservations.push(created);
        return created;
      });
    },

    async settleReservation(reservationId, spentKrw, status, providerCalled) {
      return withLock(() => {
        const row = state().reservations.find(
          (item) => item.id === reservationId,
        );
        if (!row) return;
        row.spentKrw = spentKrw;
        row.status = status;
        row.providerCalled = providerCalled;
        row.settledAt = nowIso();
      });
    },

    async reserveBudget(input) {
      return withLock(() => {
        const snap = snapshotSums();
        const min = input.minKrw ?? minCallEstimateKrw();
        if (snap.hardStopActive) {
          return {
            ok: false as const,
            kind: "hard_stop" as const,
            snapshot: snap,
          };
        }
        if (snap.reservedKrw === 0 && snap.remainingKrw < min) {
          if (!state().budget.hardStopActive) {
            state().budget.hardStopActive = true;
            state().budget.hardStopAt = nowIso();
            state().budget.hardStopReason = "cap_reached";
          }
          return {
            ok: false as const,
            kind: "hard_stop" as const,
            snapshot: { ...snap, hardStopActive: true },
          };
        }
        if (snap.remainingKrw < input.estimateKrw) {
          return {
            ok: false as const,
            kind: "temporary" as const,
            snapshot: snap,
          };
        }
        const created: ReservationRecord = {
          id: id(),
          userId: input.userId,
          jobId: input.jobId,
          callKind: input.callKind,
          reservedKrw: input.estimateKrw,
          spentKrw: 0,
          status: "held",
          providerCalled: false,
          createdAt: nowIso(),
          settledAt: null,
        };
        state().reservations.push(created);
        const next = snapshotSums();
        return {
          ok: true as const,
          reservationId: created.id,
          reservedKrw: input.estimateKrw,
          snapshot: next,
        };
      });
    },

    async settleBudget(reservationId, spentKrw, providerCalled) {
      return withLock(() => {
        const row = state().reservations.find(
          (item) => item.id === reservationId,
        );
        if (!row) return;
        if (row.status === "released" && providerCalled) {
          row.spentKrw = Math.max(spentKrw, 0);
          row.status = "captured";
          row.providerCalled = true;
          row.settledAt = nowIso();
        } else if (row.status !== "held") {
          return;
        } else {
          row.spentKrw = providerCalled ? Math.max(spentKrw, 0) : 0;
          row.status = providerCalled ? "captured" : "released";
          row.providerCalled = providerCalled;
          row.settledAt = nowIso();
        }
        const snap = snapshotSums();
        if (snap.spentKrw >= snap.limitKrw && !state().budget.hardStopActive) {
          state().budget.hardStopActive = true;
          state().budget.hardStopAt = nowIso();
          state().budget.hardStopReason = "cap_reached";
        }
      });
    },

    async getBudgetView() {
      const snap = snapshotSums();
      return {
        ...snap,
        hardStopAt: state().budget.hardStopAt,
        hardStopReason: state().budget.hardStopReason,
      };
    },

    async expireWaitingJobs() {
      return withLock(() => {
        const now = Date.now();
        const staleCutoff = now - 10 * 60 * 1000;
        for (const job of state().jobs.values()) {
          if (
            job.status === "generating" &&
            !job.deletedAt &&
            new Date(job.updatedAt).getTime() < staleCutoff
          ) {
            job.status = "failed";
            job.updatedAt = nowIso();
          }
        }
        const expiredIds: string[] = [];
        for (const job of state().jobs.values()) {
          if (
            job.waitExpiresAt &&
            new Date(job.waitExpiresAt).getTime() <= now &&
            (job.status === "asking" || job.status === "queued") &&
            !job.deletedAt
          ) {
            job.status = "expired";
            job.updatedAt = nowIso();
            expiredIds.push(job.id);
          }
        }
        let released = 0;
        for (const row of state().reservations) {
          if (
            row.status === "held" &&
            row.jobId &&
            expiredIds.includes(row.jobId)
          ) {
            row.status = "released";
            row.spentKrw = 0;
            row.settledAt = nowIso();
            released += 1;
          }
        }
        return { expiredIds, released };
      });
    },

    async captureStaleReservations(olderThanMs = 10 * 60 * 1000) {
      return withLock(() => {
        const cutoff = Date.now() - olderThanMs;
        let captured = 0;
        for (const row of state().reservations) {
          if (
            row.status === "held" &&
            new Date(row.createdAt).getTime() < cutoff
          ) {
            row.status = "captured";
            row.spentKrw = row.reservedKrw;
            row.providerCalled = true;
            row.settledAt = nowIso();
            captured += 1;
          }
        }
        const snap = snapshotSums();
        if (snap.spentKrw >= snap.limitKrw && !state().budget.hardStopActive) {
          state().budget.hardStopActive = true;
          state().budget.hardStopAt = nowIso();
          state().budget.hardStopReason = "cap_reached";
        }
        return captured;
      });
    },

    async insertEvent(event) {
      state().events.push({
        id: id(),
        event_name: event.event_name,
        user_id: event.user_id,
        session_id: event.session_id,
        job_id: event.job_id,
        props: event.props,
        occurredAt: event.occurredAt ?? nowIso(),
      });
    },

    async listEvents() {
      return state().events;
    },

    async getBudgetState() {
      return state().budget;
    },

    async setHardStop(reason) {
      if (state().budget.hardStopActive) return;
      state().budget = {
        ...state().budget,
        hardStopActive: true,
        hardStopAt: nowIso(),
        hardStopReason: reason,
      };
    },

    async insertLaunchAlert(email, userId) {
      const existing = state().alerts.find((row) => row.email === email);
      if (existing) return { duplicate: true, record: existing };
      const record: LaunchAlertRecord = {
        id: id(),
        email,
        userId,
        createdAt: nowIso(),
      };
      state().alerts.push(record);
      return { duplicate: false, record };
    },

    async countLaunchAlerts() {
      return new Set(state().alerts.map((row) => row.email)).size;
    },

    async deleteLaunchAlertsForUser(userId) {
      state().alerts = state().alerts.filter((row) => row.userId !== userId);
    },

    async purgeExpired(retentionDays) {
      const cutoff = new Date(
        Date.now() - retentionDays * 24 * 60 * 60 * 1000,
      ).toISOString();
      let bodiesDeleted = 0;
      const deletedUserIds = new Set(
        [...state().profiles.values()]
          .filter((profile) => profile.deletedAt && profile.deletedAt < cutoff)
          .map((profile) => profile.authUserId),
      );
      const deletedJobIds = new Set(
        [...state().jobs.values()]
          .filter((job) => job.deletedAt && job.deletedAt < cutoff)
          .map((job) => job.id),
      );
      for (const job of state().jobs.values()) {
        if (
          job.createdAt < cutoff ||
          (job.deletedAt && job.deletedAt < cutoff)
        ) {
          if (job.originalMasked || job.finalMasked) bodiesDeleted += 1;
          job.originalMasked = "";
          job.finalMasked = null;
          job.reasonText = null;
          job.answersJson = {};
          job.questions = [];
        }
      }
      for (const row of state().ledger) {
        if (
          row.userId &&
          (deletedUserIds.has(row.userId) ||
            (row.jobId && deletedJobIds.has(row.jobId)))
        ) {
          row.userId = null;
        }
      }
      for (const row of state().reservations) {
        if (
          row.userId &&
          (deletedUserIds.has(row.userId) ||
            (row.jobId && deletedJobIds.has(row.jobId)))
        ) {
          row.userId = null;
        }
      }
      for (const row of state().events) {
        if (
          row.user_id &&
          (deletedUserIds.has(row.user_id) ||
            (row.job_id && deletedJobIds.has(row.job_id)))
        ) {
          row.user_id = null;
        }
      }
      return { bodiesDeleted };
    },

    async anonymizeUser(userId) {
      const profile = state().profiles.get(userId);
      if (profile) profile.deletedAt = nowIso();
      for (const job of state().jobs.values()) {
        if (job.userId === userId) {
          job.originalMasked = "";
          job.finalMasked = null;
          job.reasonText = null;
          job.answersJson = {};
          job.questions = [];
          job.userId = null;
          job.deletedAt = nowIso();
          job.status = "deleted";
        }
      }
      for (const row of state().ledger) {
        if (row.userId === userId) row.userId = null;
      }
      for (const row of state().reservations) {
        if (row.userId === userId) row.userId = null;
      }
      for (const row of state().events) {
        if (row.user_id === userId) row.user_id = null;
      }
      state().alerts = state().alerts.filter((row) => row.userId !== userId);
    },
  };
}
