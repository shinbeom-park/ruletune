import { minCallEstimateKrw } from "@/lib/budget-math";
import { LIMITS } from "@/lib/limits";
import { getBudgetLimitKrw } from "@/lib/env";
import { createServiceRoleClient } from "@/server/supabase-admin";
import type {
  JobRecord,
  LedgerRecord,
  ReservationRecord,
  Store,
} from "@/server/types";
import type { QuestionCard } from "@/lib/types";

type JobRow = {
  id: string;
  user_id: string | null;
  target_service: JobRecord["targetService"];
  status: JobRecord["status"];
  original_char_count: number;
  ai_call_count: number;
  wait_expires_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  system_failed?: boolean;
};

type BodyRow = {
  job_id: string;
  original_masked: string;
  answers_json: unknown;
  questions_json: QuestionCard[];
  final_masked: string | null;
  reason_text: string | null;
  result_kind: "changed" | "kept" | null;
};

function mapLedger(row: {
  id: string;
  user_id: string | null;
  delta: number;
  reason: string;
  job_id: string | null;
  idempotency_key: string | null;
  created_at: string;
}): LedgerRecord {
  return {
    id: row.id,
    userId: row.user_id,
    delta: row.delta,
    reason: row.reason,
    jobId: row.job_id,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
  };
}

function mapReservation(row: {
  id: string;
  user_id: string | null;
  job_id: string | null;
  call_kind: ReservationRecord["callKind"];
  reserved_krw: number;
  spent_krw: number;
  status: ReservationRecord["status"];
  provider_called: boolean;
  created_at: string;
  settled_at: string | null;
}): ReservationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    jobId: row.job_id,
    callKind: row.call_kind,
    reservedKrw: row.reserved_krw,
    spentKrw: row.spent_krw,
    status: row.status,
    providerCalled: row.provider_called,
    createdAt: row.created_at,
    settledAt: row.settled_at,
  };
}

function mergeJob(job: JobRow, body: BodyRow | null): JobRecord {
  return {
    id: job.id,
    userId: job.user_id,
    targetService: job.target_service,
    status: job.status,
    originalCharCount: job.original_char_count,
    aiCallCount: job.ai_call_count,
    waitExpiresAt: job.wait_expires_at,
    createdAt: job.created_at,
    updatedAt: job.updated_at,
    deletedAt: job.deleted_at,
    originalMasked: body?.original_masked ?? "",
    answersJson: body?.answers_json ?? {},
    questions: body?.questions_json ?? [],
    finalMasked: body?.final_masked ?? null,
    reasonText: body?.reason_text ?? null,
    resultKind: body?.result_kind ?? null,
    systemFailed: Boolean(job.system_failed),
  };
}

export function createSupabaseStore(): Store {
  const db = () => createServiceRoleClient();

  return {
    async getOrCreateProfile(user) {
      const client = db();
      await client
        .from("profiles")
        .upsert(
          { user_id: user.authUserId },
          { onConflict: "user_id", ignoreDuplicates: true },
        );
      const { data, error } = await client
        .from("profiles")
        .select("user_id, analytics_user_id, first_success_at, deleted_at")
        .eq("user_id", user.authUserId)
        .single();
      if (error) throw error;
      await client.from("credit_ledger").upsert(
        {
          user_id: user.authUserId,
          delta: LIMITS.credits.signupGrant,
          reason: "signup",
          idempotency_key: `signup:${user.authUserId}`,
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true },
      );
      return {
        authUserId: user.authUserId,
        email: user.email,
        analyticsUserId: data.analytics_user_id,
        firstSuccessAt: data.first_success_at,
        deletedAt: data.deleted_at,
      };
    },

    async getProfile(userId) {
      const { data } = await db()
        .from("profiles")
        .select("user_id, analytics_user_id, first_success_at, deleted_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (!data) return null;
      return {
        authUserId: data.user_id,
        email: null,
        analyticsUserId: data.analytics_user_id,
        firstSuccessAt: data.first_success_at,
        deletedAt: data.deleted_at,
      };
    },

    async recordFirstSuccess(userId) {
      await db()
        .from("profiles")
        .update({ first_success_at: new Date().toISOString() })
        .eq("user_id", userId)
        .is("first_success_at", null);
    },

    async getJob(id) {
      const client = db();
      const { data: job } = await client
        .from("jobs")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (!job) return null;
      const { data: body } = await client
        .from("job_bodies")
        .select("*")
        .eq("job_id", id)
        .maybeSingle();
      return mergeJob(job as JobRow, (body as BodyRow | null) ?? null);
    },

    async listJobs(userId) {
      const client = db();
      const { data: jobs } = await client
        .from("jobs")
        .select("*")
        .eq("user_id", userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      const ids = (jobs ?? []).map((job) => job.id);
      const { data: bodies } = ids.length
        ? await client.from("job_bodies").select("*").in("job_id", ids)
        : { data: [] };
      const bodyById = new Map(
        (bodies ?? []).map((body) => [body.job_id, body as BodyRow]),
      );
      return (jobs ?? []).map((job) =>
        mergeJob(job as JobRow, bodyById.get(job.id) ?? null),
      );
    },

    async createJob(input) {
      const client = db();
      const { data: job, error } = await client
        .from("jobs")
        .insert({
          user_id: input.userId,
          target_service: input.targetService,
          status: "asking",
          original_char_count: input.originalCharCount,
          wait_expires_at: input.waitExpiresAt,
          system_failed: false,
        })
        .select("*")
        .single();
      if (error) throw error;
      const { data: body, error: bodyError } = await client
        .from("job_bodies")
        .insert({
          job_id: job.id,
          original_masked: input.originalMasked,
          questions_json: input.questions,
        })
        .select("*")
        .single();
      if (bodyError) throw bodyError;
      return mergeJob(job as JobRow, body as BodyRow);
    },

    async updateJob(id, patch) {
      const client = db();
      const jobPatch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (patch.status !== undefined) jobPatch.status = patch.status;
      if (patch.aiCallCount !== undefined)
        jobPatch.ai_call_count = patch.aiCallCount;
      if (patch.waitExpiresAt !== undefined)
        jobPatch.wait_expires_at = patch.waitExpiresAt;
      if (patch.deletedAt !== undefined) jobPatch.deleted_at = patch.deletedAt;
      if (patch.userId !== undefined) jobPatch.user_id = patch.userId;
      if (patch.systemFailed !== undefined)
        jobPatch.system_failed = patch.systemFailed;
      if (patch.updatedAt !== undefined) jobPatch.updated_at = patch.updatedAt;
      if (Object.keys(jobPatch).length > 1) {
        const { error } = await client
          .from("jobs")
          .update(jobPatch)
          .eq("id", id);
        if (error) throw error;
      }
      const bodyPatch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (patch.originalMasked !== undefined)
        bodyPatch.original_masked = patch.originalMasked;
      if (patch.answersJson !== undefined)
        bodyPatch.answers_json = patch.answersJson;
      if (patch.questions !== undefined)
        bodyPatch.questions_json = patch.questions;
      if (patch.finalMasked !== undefined)
        bodyPatch.final_masked = patch.finalMasked;
      if (patch.reasonText !== undefined)
        bodyPatch.reason_text = patch.reasonText;
      if (patch.resultKind !== undefined)
        bodyPatch.result_kind = patch.resultKind;
      if (Object.keys(bodyPatch).length > 1) {
        const { error } = await client
          .from("job_bodies")
          .update(bodyPatch)
          .eq("job_id", id);
        if (error) throw error;
      }
      return this.getJob(id);
    },

    async countJobsSince(userId, sinceIso) {
      const { count } = await db()
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("created_at", sinceIso)
        .eq("system_failed", false);
      return count ?? 0;
    },

    async countJobsTodayKst(userId) {
      const { seoulDayStartUtc } = await import("@/lib/seoul-day");
      return this.countJobsSince(userId, seoulDayStartUtc().toISOString());
    },

    async countInProgress(userId) {
      const { count } = await db()
        .from("jobs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("deleted_at", null)
        .in("status", ["asking", "queued", "generating"])
        .gt("wait_expires_at", new Date().toISOString());
      return count ?? 0;
    },

    async createJobChecked(input) {
      const { data, error } = await db().rpc("create_job_checked", {
        p_user: input.userId,
        p_target: input.targetService,
        p_original: input.originalMasked,
        p_chars: input.originalCharCount,
        p_wait: input.waitExpiresAt,
        p_questions: input.questions,
      });
      if (error) throw error;
      if (!data?.ok) {
        const code = data?.code === "in_progress" ? "in_progress" : "daily_cap";
        return { ok: false as const, code };
      }
      const job = await this.getJob(data.job_id);
      if (!job) throw new Error("create_job_checked missing row");
      return { ok: true as const, job };
    },

    async beginGeneration(jobId, userId, calls = 1) {
      const { data, error } = await db().rpc("begin_generation", {
        p_job: jobId,
        p_user: userId,
        p_calls: calls,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) return null;
      return this.getJob(jobId);
    },

    async completeJob(input) {
      const { data, error } = await db().rpc("complete_job", {
        p_job: input.jobId,
        p_user: input.userId,
        p_final: input.finalMasked,
        p_reason: input.reasonText,
        p_result_kind: input.resultKind,
        p_answers: input.answersJson,
      });
      if (error) {
        if (String(error.message).includes("save_failed")) {
          return { ok: false as const, code: "save_failed" as const };
        }
        throw error;
      }
      if (!data?.ok) {
        const code = data?.code;
        if (
          code === "no_credit" ||
          code === "not_found" ||
          code === "save_failed" ||
          code === "conflict"
        ) {
          return { ok: false as const, code };
        }
        return { ok: false as const, code: "conflict" as const };
      }
      const job = await this.getJob(input.jobId);
      if (!job) return { ok: false as const, code: "not_found" as const };
      return { ok: true as const, job, remaining: Number(data.remaining ?? 0) };
    },

    async reserveBudget(input) {
      const { data, error } = await db().rpc("reserve_budget", {
        p_job: input.jobId,
        p_user: input.userId,
        p_kind: input.callKind,
        p_est: input.estimateKrw,
        p_min: input.minKrw ?? minCallEstimateKrw(),
      });
      if (error) throw error;
      const snapshot = {
        limitKrw: Number(data.limit_krw),
        spentKrw: Number(data.spent_krw),
        reservedKrw: Number(data.reserved_held_krw ?? data.reserved_krw ?? 0),
        remainingKrw: Number(data.remaining_krw),
        hardStopActive: Boolean(data.hard_stop_active),
      };
      if (!data.ok) {
        return {
          ok: false as const,
          kind: data.kind as "hard_stop" | "temporary",
          snapshot,
        };
      }
      return {
        ok: true as const,
        reservationId: data.reservation_id as string,
        reservedKrw: Number(data.reserved_krw),
        snapshot,
      };
    },

    async settleBudget(id, spentKrw, providerCalled) {
      const { error } = await db().rpc("settle_budget", {
        p_id: id,
        p_spent: spentKrw,
        p_called: providerCalled,
      });
      if (error) throw error;
    },

    async getBudgetView() {
      const { data } = await db()
        .from("v_budget")
        .select("*")
        .limit(1)
        .maybeSingle();
      return {
        limitKrw:
          data?.limit_krw ?? getBudgetLimitKrw(LIMITS.aiBudgetHardStopKrw),
        spentKrw: data?.spent_krw ?? 0,
        reservedKrw: data?.reserved_krw ?? 0,
        remainingKrw: data?.remaining_krw ?? 0,
        hardStopActive: Boolean(data?.hard_stop_active),
        hardStopAt: data?.hard_stop_at ?? null,
        hardStopReason: data?.hard_stop_reason ?? null,
      };
    },

    async expireWaitingJobs() {
      const { data, error } = await db().rpc("expire_waiting_jobs");
      if (error) throw error;
      return {
        expiredIds: (data?.expired_ids ?? []) as string[],
        released: Number(data?.released ?? 0),
      };
    },

    async captureStaleReservations() {
      const { data, error } = await db().rpc("capture_stale_reservations");
      if (error) throw error;
      return Number(data?.captured ?? 0);
    },

    async listLedger(userId) {
      const { data } = await db()
        .from("credit_ledger")
        .select("*")
        .eq("user_id", userId);
      return (data ?? []).map(mapLedger);
    },

    async listAllLedger() {
      const { data } = await db().from("credit_ledger").select("*");
      return (data ?? []).map(mapLedger);
    },

    async insertLedger(row) {
      const client = db();
      if (row.idempotencyKey) {
        const { data: existing } = await client
          .from("credit_ledger")
          .select("*")
          .eq("idempotency_key", row.idempotencyKey)
          .maybeSingle();
        if (existing) return { inserted: false, row: mapLedger(existing) };
      }
      const { data, error } = await client
        .from("credit_ledger")
        .insert({
          user_id: row.userId,
          delta: row.delta,
          reason: row.reason,
          job_id: row.jobId,
          idempotency_key: row.idempotencyKey,
        })
        .select("*")
        .single();
      if (error?.code === "23505" && row.idempotencyKey) {
        const { data: again } = await client
          .from("credit_ledger")
          .select("*")
          .eq("idempotency_key", row.idempotencyKey)
          .single();
        if (!again) throw error;
        return { inserted: false, row: mapLedger(again) };
      }
      if (error) throw error;
      return { inserted: true, row: mapLedger(data) };
    },

    async listReservations() {
      const { data } = await db().from("budget_reservations").select("*");
      return (data ?? []).map(mapReservation);
    },

    async listHeldReservationsForJob(jobId) {
      const { data } = await db()
        .from("budget_reservations")
        .select("*")
        .eq("job_id", jobId)
        .eq("status", "held");
      return (data ?? []).map(mapReservation);
    },

    async insertReservation(row) {
      const { data, error } = await db()
        .from("budget_reservations")
        .insert({
          user_id: row.userId,
          job_id: row.jobId,
          call_kind: row.callKind,
          reserved_krw: row.reservedKrw,
          spent_krw: row.spentKrw,
          status: row.status,
          provider_called: row.providerCalled,
        })
        .select("*")
        .single();
      if (error) throw error;
      return {
        id: data.id,
        userId: data.user_id,
        jobId: data.job_id,
        callKind: data.call_kind,
        reservedKrw: data.reserved_krw,
        spentKrw: data.spent_krw,
        status: data.status,
        providerCalled: data.provider_called,
        createdAt: data.created_at,
        settledAt: data.settled_at,
      };
    },

    async settleReservation(id, spentKrw, status, providerCalled) {
      const { error } = await db()
        .from("budget_reservations")
        .update({
          spent_krw: spentKrw,
          status,
          provider_called: providerCalled,
          settled_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },

    async insertEvent(event) {
      const row: Record<string, unknown> = {
        event_name: event.event_name,
        user_id: event.user_id,
        session_id: event.session_id,
        job_id: event.job_id,
        props: event.props,
      };
      if (event.occurredAt) row.occurred_at = event.occurredAt;
      const { error } = await db().from("events").insert(row);
      if (error) throw error;
    },

    async listEvents() {
      const { data } = await db().from("events").select("*");
      return (data ?? []).map((row) => ({
        id: row.id,
        event_name: row.event_name,
        user_id: row.user_id,
        session_id: row.session_id,
        job_id: row.job_id,
        props: row.props,
        occurredAt: row.occurred_at,
      }));
    },

    async getBudgetState() {
      const { data } = await db()
        .from("budget_state")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      return {
        hardStopActive: data?.hard_stop_active ?? false,
        hardStopAt: data?.hard_stop_at ?? null,
        hardStopReason: data?.hard_stop_reason ?? null,
        limitKrw:
          data?.limit_krw ?? getBudgetLimitKrw(LIMITS.aiBudgetHardStopKrw),
      };
    },

    async setHardStop(reason) {
      await db()
        .from("budget_state")
        .update({
          hard_stop_active: true,
          hard_stop_at: new Date().toISOString(),
          hard_stop_reason: reason,
        })
        .eq("id", 1)
        .eq("hard_stop_active", false);
    },

    async insertLaunchAlert(email, userId) {
      const client = db();
      const { data: existing } = await client
        .from("launch_alerts")
        .select("*")
        .eq("email", email)
        .maybeSingle();
      if (existing) {
        return {
          duplicate: true,
          record: {
            id: existing.id,
            email: existing.email,
            userId: existing.user_id,
            createdAt: existing.created_at,
          },
        };
      }
      const { data, error } = await client
        .from("launch_alerts")
        .insert({ email, user_id: userId })
        .select("*")
        .single();
      if (error) {
        if (error.code === "23505") {
          const { data: again } = await client
            .from("launch_alerts")
            .select("*")
            .eq("email", email)
            .single();
          return {
            duplicate: true,
            record: {
              id: again.id,
              email: again.email,
              userId: again.user_id,
              createdAt: again.created_at,
            },
          };
        }
        throw error;
      }
      return {
        duplicate: false,
        record: {
          id: data.id,
          email: data.email,
          userId: data.user_id,
          createdAt: data.created_at,
        },
      };
    },

    async countLaunchAlerts() {
      const { count } = await db()
        .from("launch_alerts")
        .select("email", { count: "exact", head: true });
      return count ?? 0;
    },

    async deleteLaunchAlertsForUser(userId) {
      await db().from("launch_alerts").delete().eq("user_id", userId);
    },

    async purgeExpired(retentionDays) {
      const { data, error } = await db().rpc("purge_expired_bodies", {
        retention_days: retentionDays,
      });
      if (error) throw error;
      return { bodiesDeleted: Number(data?.bodies_deleted ?? 0) };
    },

    async anonymizeUser(userId) {
      const { error } = await db().rpc("anonymize_user", {
        target_user: userId,
      });
      if (error) throw error;
    },
  };
}
