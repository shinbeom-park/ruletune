import type { CallKind } from "@/lib/budget-math";
import type { ParsedAnalyticsEvent } from "@/lib/events/schema";
import type {
  JobStatus,
  QuestionCard,
  ReadyTargetServiceId,
} from "@/lib/types";

export type SessionUser = {
  authUserId: string;
  email: string | null;
  analyticsUserId: string;
  firstSuccessAt: string | null;
  deletedAt: string | null;
};

export type JobRecord = {
  id: string;
  userId: string | null;
  targetService: ReadyTargetServiceId;
  status: JobStatus;
  originalCharCount: number;
  aiCallCount: number;
  waitExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  originalMasked: string;
  answersJson: unknown;
  questions: QuestionCard[];
  finalMasked: string | null;
  reasonText: string | null;
  resultKind: "changed" | "kept" | null;
  systemFailed: boolean;
};

export type LedgerRecord = {
  id: string;
  userId: string | null;
  delta: number;
  reason: string;
  jobId: string | null;
  idempotencyKey: string | null;
  createdAt: string;
};

export type ReservationRecord = {
  id: string;
  userId: string | null;
  jobId: string | null;
  callKind: CallKind;
  reservedKrw: number;
  spentKrw: number;
  status: "held" | "captured" | "released";
  providerCalled: boolean;
  createdAt: string;
  settledAt: string | null;
};

export type EventRecord = ParsedAnalyticsEvent & {
  id: string;
  occurredAt: string;
};

export type LaunchAlertRecord = {
  id: string;
  email: string;
  userId: string | null;
  createdAt: string;
};

export type BudgetStateRecord = {
  hardStopActive: boolean;
  hardStopAt: string | null;
  hardStopReason: "cap_reached" | "provider_limit" | null;
  limitKrw: number;
};

export type Store = {
  getOrCreateProfile(user: {
    authUserId: string;
    email: string | null;
  }): Promise<SessionUser>;
  getJob(id: string): Promise<JobRecord | null>;
  listJobs(userId: string): Promise<JobRecord[]>;
  createJob(input: {
    userId: string;
    targetService: ReadyTargetServiceId;
    originalMasked: string;
    originalCharCount: number;
    waitExpiresAt: string;
    questions: QuestionCard[];
  }): Promise<JobRecord>;
  updateJob(
    id: string,
    patch: Partial<
      Pick<
        JobRecord,
        | "status"
        | "aiCallCount"
        | "answersJson"
        | "questions"
        | "originalMasked"
        | "finalMasked"
        | "reasonText"
        | "resultKind"
        | "waitExpiresAt"
        | "deletedAt"
        | "userId"
        | "systemFailed"
        | "updatedAt"
      >
    >,
  ): Promise<JobRecord | null>;
  countJobsSince(userId: string, sinceIso: string): Promise<number>;
  countJobsTodayKst(userId: string, now?: Date): Promise<number>;
  countInProgress(userId: string): Promise<number>;
  createJobChecked(input: {
    userId: string;
    targetService: ReadyTargetServiceId;
    originalMasked: string;
    originalCharCount: number;
    waitExpiresAt: string;
    questions: QuestionCard[];
  }): Promise<
    | { ok: true; job: JobRecord }
    | { ok: false; code: "daily_cap" | "in_progress" }
  >;
  beginGeneration(
    jobId: string,
    userId: string,
    calls?: number,
  ): Promise<JobRecord | null>;
  completeJob(input: {
    jobId: string;
    userId: string;
    finalMasked: string;
    reasonText: string;
    resultKind: "changed" | "kept";
    answersJson: unknown;
  }): Promise<
    | { ok: true; job: JobRecord; remaining: number }
    | {
        ok: false;
        code: "no_credit" | "not_found" | "save_failed" | "conflict";
      }
  >;
  reserveBudget(input: {
    jobId: string;
    userId: string | null;
    callKind: CallKind;
    estimateKrw: number;
    minKrw?: number;
  }): Promise<
    | {
        ok: true;
        reservationId: string;
        reservedKrw: number;
        snapshot: {
          limitKrw: number;
          spentKrw: number;
          reservedKrw: number;
          remainingKrw: number;
          hardStopActive: boolean;
        };
      }
    | {
        ok: false;
        kind: "hard_stop" | "temporary";
        snapshot: {
          limitKrw: number;
          spentKrw: number;
          reservedKrw: number;
          remainingKrw: number;
          hardStopActive: boolean;
        };
      }
  >;
  settleBudget(
    id: string,
    spentKrw: number,
    providerCalled: boolean,
  ): Promise<void>;
  getBudgetView(): Promise<{
    limitKrw: number;
    spentKrw: number;
    reservedKrw: number;
    remainingKrw: number;
    hardStopActive: boolean;
    hardStopAt: string | null;
    hardStopReason: "cap_reached" | "provider_limit" | null;
  }>;
  expireWaitingJobs(): Promise<{ expiredIds: string[]; released: number }>;
  captureStaleReservations(olderThanMs?: number): Promise<number>;
  recordFirstSuccess(userId: string): Promise<void>;
  getProfile(userId: string): Promise<SessionUser | null>;
  listLedger(userId: string): Promise<LedgerRecord[]>;
  listAllLedger(): Promise<LedgerRecord[]>;
  insertLedger(row: Omit<LedgerRecord, "id" | "createdAt">): Promise<{
    inserted: boolean;
    row: LedgerRecord;
  }>;
  listReservations(): Promise<ReservationRecord[]>;
  listHeldReservationsForJob(jobId: string): Promise<ReservationRecord[]>;
  insertReservation(
    row: Omit<ReservationRecord, "id" | "createdAt" | "settledAt">,
  ): Promise<ReservationRecord>;
  settleReservation(
    id: string,
    spentKrw: number,
    status: "captured" | "released",
    providerCalled: boolean,
  ): Promise<void>;
  insertEvent(
    event: Omit<ParsedAnalyticsEvent, "occurred_at"> & { occurredAt?: string },
  ): Promise<void>;
  listEvents(): Promise<EventRecord[]>;
  getBudgetState(): Promise<BudgetStateRecord>;
  setHardStop(reason: "cap_reached" | "provider_limit"): Promise<void>;
  insertLaunchAlert(
    email: string,
    userId: string | null,
  ): Promise<{
    duplicate: boolean;
    record: LaunchAlertRecord;
  }>;
  countLaunchAlerts(): Promise<number>;
  deleteLaunchAlertsForUser(userId: string): Promise<void>;
  purgeExpired(retentionDays: number): Promise<{ bodiesDeleted: number }>;
  anonymizeUser(userId: string): Promise<void>;
};
