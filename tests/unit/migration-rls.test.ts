import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readdirSync("supabase/migrations")
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join("supabase/migrations", name), "utf8"))
  .join("\n");

const DEFINER_FNS = [
  "purge_expired_bodies(integer)",
  "anonymize_user(uuid)",
  "reserve_budget(uuid, uuid, text, integer, integer)",
  "settle_budget(uuid, integer, boolean)",
  "begin_generation(uuid, uuid, integer)",
  "complete_job(uuid, uuid, text, text, text, jsonb)",
  "create_job_checked(uuid, text, text, integer, timestamptz, jsonb)",
  "expire_waiting_jobs()",
  "capture_stale_reservations()",
];

describe("마이그레이션 RLS/REVOKE", () => {
  it("보호 테이블과 뷰에서 anon·authenticated 권한을 회수한다", () => {
    for (const name of [
      "public.events",
      "public.launch_alerts",
      "public.credit_ledger",
      "public.budget_reservations",
      "public.v_daily_funnel",
      "public.v_value_signals",
      "public.v_budget",
      "public.v_budget_daily",
    ]) {
      expect(sql).toMatch(
        new RegExp(
          `revoke all on (table )?${name.replace(".", "\\.")} from anon, authenticated`,
          "i",
        ),
      );
    }
  });

  it("security definer RPC는 public·anon·authenticated execute를 회수한다", () => {
    for (const fn of DEFINER_FNS) {
      const escaped = fn.replace(/[()]/g, "\\$&").replace(/, /g, ",\\s*");
      expect(sql).toMatch(
        new RegExp(
          `revoke all on function public\\.${escaped} from public, anon, authenticated`,
          "i",
        ),
      );
    }
  });

  it("집계 뷰는 security_invoker=true 이다", () => {
    expect(
      sql.match(/security_invoker\s*=\s*true/g)?.length,
    ).toBeGreaterThanOrEqual(3);
  });

  it("complete_job·create_job_checked·begin_generation 시그니처를 잠금과 맞춘다", () => {
    expect(sql).toContain(
      "perform pg_advisory_xact_lock(hashtext(p_user::text));",
    );
    expect(sql).toContain("and status = 'generating'");
    expect(sql).toContain("'code', 'conflict'");
    expect(sql).toContain("'code', 'in_progress'");
    expect(sql).toContain("p_calls integer");
    expect(sql).toContain("ai_call_count + p_calls <= 4");
    expect(sql).toContain("p_min integer");
    expect(sql).toContain("status in ('asking', 'queued')");
    expect(sql).toContain("v_row.status = 'released' and p_called");
  });

  it("v_budget_daily는 일자 CTE만 서브쿼리에서 참조한다", () => {
    expect(sql).toContain("with days as (");
    expect(sql).not.toMatch(
      /timezone\('Asia\/Seoul',\s*e\.occurred_at\)::date\s*=\s*timezone\('Asia\/Seoul',\s*r\.created_at\)::date/,
    );
    expect(sql).toContain(
      "and timezone('Asia/Seoul', e.occurred_at)::date = d.day",
    );
  });

  it("파기 시 본문을 지우고 원장·이벤트는 삭제된 사용자·작업만 user_id NULL", () => {
    expect(sql).toContain("delete from public.job_bodies");
    expect(sql).toContain("from public.profiles p");
    expect(sql).toContain("p.deleted_at is not null");
    expect(sql).toContain("j.deleted_at is not null");
  });
});
