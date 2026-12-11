-- RuleTune stage 3 schema.
-- events / launch_alerts / credit_ledger / budget_reservations and the three
-- aggregate views are service-role only.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  analytics_user_id uuid not null unique default gen_random_uuid(),
  first_success_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id),
  target_service text not null check (target_service in ('chatgpt', 'claude')),
  status text not null check (
    status in (
      'draft',
      'queued',
      'asking',
      'generating',
      'completed',
      'failed',
      'cancelled',
      'expired',
      'deleted'
    )
  ),
  original_char_count integer not null default 0,
  ai_call_count integer not null default 0,
  wait_expires_at timestamptz,
  system_failed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.job_bodies (
  job_id uuid primary key references public.jobs (id) on delete cascade,
  original_masked text not null,
  answers_json jsonb not null default '{}'::jsonb,
  questions_json jsonb not null default '[]'::jsonb,
  final_masked text,
  reason_text text,
  result_kind text check (result_kind in ('changed', 'kept')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  delta integer not null,
  reason text not null,
  job_id uuid,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.budget_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  job_id uuid,
  call_kind text not null check (
    call_kind in ('analysis', 'explain', 'generate', 'retry')
  ),
  reserved_krw integer not null check (reserved_krw >= 0),
  spent_krw integer not null default 0 check (spent_krw >= 0),
  status text not null check (status in ('held', 'captured', 'released')),
  provider_called boolean not null default false,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  event_name text not null,
  user_id uuid,
  session_id uuid not null,
  job_id uuid,
  props jsonb not null default '{}'::jsonb
);

create table if not exists public.launch_alerts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  user_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.budget_state (
  id integer primary key check (id = 1),
  hard_stop_active boolean not null default false,
  hard_stop_at timestamptz,
  hard_stop_reason text check (hard_stop_reason in ('cap_reached', 'provider_limit')),
  limit_krw integer not null default 10000
);

insert into public.budget_state (id, limit_krw)
values (1, 10000)
on conflict (id) do nothing;

create index if not exists jobs_user_created_idx on public.jobs (user_id, created_at desc);
create index if not exists events_name_time_idx on public.events (event_name, occurred_at);
create index if not exists events_day_idx on public.events ((timezone('Asia/Seoul', occurred_at)::date));
create index if not exists ledger_user_idx on public.credit_ledger (user_id, created_at);
create index if not exists budget_status_idx on public.budget_reservations (status, created_at);

-- Views: Asia/Seoul day buckets. security_invoker so missing grants fail closed.
create or replace view public.v_daily_funnel
with (security_invoker = true) as
select
  timezone('Asia/Seoul', occurred_at)::date as day,
  count(*) filter (where event_name = 'submit_clicked') as submit_clicked_count,
  count(*) filter (where event_name = 'confirm_sent') as confirm_sent_count,
  count(*) filter (where event_name = 'server_pii_blocked') as server_pii_blocked_count,
  count(*) filter (where event_name = 'job_submitted') as job_submitted_count,
  count(*) filter (where event_name = 'answers_submitted') as answers_submitted_count,
  count(*) filter (
    where event_name = 'answers_submitted'
      and props->>'submit_kind' = 'auto_organize'
  ) as auto_organize_count,
  count(*) filter (where event_name = 'generate_requested') as generate_requested_count,
  count(*) filter (where event_name = 'job_completed') as completed_count,
  count(*) filter (
    where event_name = 'job_completed' and props->>'result_kind' = 'changed'
  ) as completed_changed_count,
  count(*) filter (
    where event_name = 'job_completed' and props->>'result_kind' = 'kept'
  ) as completed_kept_count,
  count(*) filter (where event_name = 'job_failed') as failed_count,
  (
    count(*) filter (where event_name = 'job_completed')::numeric
    / nullif(count(*) filter (where event_name = 'job_submitted'), 0)
  ) as completion_rate,
  count(distinct user_id) filter (where event_name = 'job_completed') as unique_users_completed
from public.events
group by 1;

create or replace view public.v_value_signals
with (security_invoker = true) as
with completed as (
  select
    timezone('Asia/Seoul', occurred_at)::date as day,
    job_id,
    user_id
  from public.events
  where event_name = 'job_completed'
),
last_applied as (
  select distinct on (job_id)
    job_id,
    timezone('Asia/Seoul', occurred_at)::date as day,
    props->>'applied' as applied
  from public.events
  where event_name = 'feedback_applied' and job_id is not null
  order by job_id, occurred_at desc
),
last_outcome as (
  select distinct on (job_id)
    job_id,
    timezone('Asia/Seoul', occurred_at)::date as day,
    props->>'outcome' as outcome
  from public.events
  where event_name = 'feedback_outcome' and job_id is not null
  order by job_id, occurred_at desc
)
select
  d.day,
  count(*) as completed_count,
  (
    select count(*)
    from public.events e
    where e.event_name = 'result_copied'
      and e.props->>'copy_kind' = 'final'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as final_copy_count,
  (
    select count(*)
    from public.events e
    where e.event_name = 'result_copied'
      and e.props->>'copy_kind' = 'original'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as original_copy_count,
  count(*) filter (where a.applied = 'yes') as applied_yes,
  count(*) filter (where a.applied = 'no') as applied_no,
  count(*) filter (where a.applied is null or a.applied = 'skipped') as applied_skipped,
  count(*) filter (where o.outcome = 'better') as outcome_better,
  count(*) filter (where o.outcome = 'same') as outcome_same,
  count(*) filter (where o.outcome = 'worse') as outcome_worse,
  count(*) filter (
    where o.outcome is null or o.outcome = 'skipped' or a.applied is distinct from 'yes'
  ) as outcome_skipped,
  (
    select count(*)
    from public.events e
    where e.event_name = 'launch_alert_requested'
      and (e.props->>'is_duplicate') = 'false'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as launch_alert_unique_count,
  (
    select count(*)
    from public.events e
    where e.event_name = 'launch_alert_requested'
      and (e.props->>'is_duplicate') = 'true'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as launch_alert_duplicate_count,
  false as visit_reason_collected,
  false as judgment_clarity_collected
from completed d
left join last_applied a on a.job_id = d.job_id
left join last_outcome o on o.job_id = d.job_id
group by d.day;

create or replace view public.v_budget
with (security_invoker = true) as
select
  s.limit_krw,
  coalesce((
    select sum(spent_krw) from public.budget_reservations where status = 'captured'
  ), 0)::int as spent_krw,
  coalesce((
    select sum(reserved_krw) from public.budget_reservations where status = 'held'
  ), 0)::int as reserved_krw,
  greatest(
    s.limit_krw
      - coalesce((select sum(spent_krw) from public.budget_reservations where status = 'captured'), 0)
      - coalesce((select sum(reserved_krw) from public.budget_reservations where status = 'held'), 0),
    0
  )::int as remaining_krw,
  s.hard_stop_active,
  s.hard_stop_at,
  s.hard_stop_reason,
  coalesce((
    select count(*) from public.budget_reservations
    where provider_called
      and s.hard_stop_at is not null
      and created_at >= s.hard_stop_at
  ), 0)::int as calls_after_stop,
  coalesce((
    select count(*) from public.events where event_name = 'call_blocked_after_stop'
  ), 0)::int as call_rejects_after_stop,
  coalesce((select count(distinct email) from public.launch_alerts), 0)::int as launch_alert_unique_total
from public.budget_state s
where s.id = 1;

create or replace view public.v_budget_daily
with (security_invoker = true) as
with days as (
  select
    timezone('Asia/Seoul', created_at)::date as day,
    coalesce(sum(spent_krw) filter (where status = 'captured'), 0)::int as spent_krw,
    coalesce(sum(reserved_krw) filter (where status = 'held'), 0)::int as reserved_open_krw,
    count(*) filter (where provider_called) as ai_call_count
  from public.budget_reservations
  group by 1
)
select
  d.day,
  d.spent_krw,
  d.reserved_open_krw,
  d.ai_call_count,
  (
    select count(*) from public.events e
    where e.event_name = 'job_completed'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as jobs_completed,
  (
    select count(*) from public.events e
    where e.event_name = 'job_failed'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as jobs_failed,
  (
    select count(*) from (
      select job_id
      from public.budget_reservations br
      where br.provider_called
        and timezone('Asia/Seoul', br.created_at)::date = d.day
      group by job_id
      having count(*) > 4
    ) overmax
  ) as calls_over_max_jobs,
  (
    select count(*) from public.events e
    where e.event_name = 'limit_blocked'
      and e.props->>'block_reason' = 'daily_cap'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as limit_blocked_daily_cap,
  (
    select count(*) from public.events e
    where e.event_name = 'limit_blocked'
      and e.props->>'block_reason' = 'char_limit'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as limit_blocked_char,
  (
    select count(*) from public.events e
    where e.event_name = 'wait_closed'
      and e.props->>'action' = 'expired'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as wait_expired_count,
  (
    select count(*) from public.events e
    where e.event_name = 'budget_temporarily_blocked'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as budget_temp_blocked_count,
  (
    select count(*) from public.events e
    where e.event_name = 'server_pii_blocked'
      and timezone('Asia/Seoul', e.occurred_at)::date = d.day
  ) as pii_blocked_count
from days d;

-- RLS on every table.
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.job_bodies enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.budget_reservations enable row level security;
alter table public.events enable row level security;
alter table public.launch_alerts enable row level security;
alter table public.budget_state enable row level security;

create policy jobs_select_own on public.jobs
  for select to authenticated
  using (user_id = auth.uid() and deleted_at is null);

create policy job_bodies_select_own on public.job_bodies
  for select to authenticated
  using (
    exists (
      select 1 from public.jobs j
      where j.id = job_id and j.user_id = auth.uid() and j.deleted_at is null
    )
  );

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (user_id = auth.uid() and deleted_at is null);

-- REVOKE select/insert from anon and authenticated on protected objects.
revoke all on table public.events from anon, authenticated;
revoke all on table public.launch_alerts from anon, authenticated;
revoke all on table public.credit_ledger from anon, authenticated;
revoke all on table public.budget_reservations from anon, authenticated;
revoke all on table public.budget_state from anon, authenticated;
revoke all on public.v_daily_funnel from anon, authenticated;
revoke all on public.v_value_signals from anon, authenticated;
revoke all on public.v_budget from anon, authenticated;
revoke all on public.v_budget_daily from anon, authenticated;

grant select, insert, update, delete on table public.events to service_role;
grant select, insert, update, delete on table public.launch_alerts to service_role;
grant select, insert, update, delete on table public.credit_ledger to service_role;
grant select, insert, update, delete on table public.budget_reservations to service_role;
grant select, insert, update, delete on table public.budget_state to service_role;
grant select on public.v_daily_funnel to service_role;
grant select on public.v_value_signals to service_role;
grant select on public.v_budget to service_role;
grant select on public.v_budget_daily to service_role;

create or replace function public.purge_expired_bodies(retention_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cutoff timestamptz := now() - make_interval(days => retention_days);
  bodies_deleted integer;
begin
  delete from public.job_bodies b
  using public.jobs j
  where b.job_id = j.id
    and (
      j.created_at < cutoff
      or (j.deleted_at is not null and j.deleted_at < cutoff)
    );
  get diagnostics bodies_deleted = row_count;

  update public.events set user_id = null
  where user_id is not null
    and (
      user_id in (
        select p.user_id from public.profiles p
        where p.deleted_at is not null and p.deleted_at < cutoff
      )
      or job_id in (
        select j.id from public.jobs j
        where j.deleted_at is not null and j.deleted_at < cutoff
      )
    );
  update public.credit_ledger set user_id = null
  where user_id is not null
    and (
      user_id in (
        select p.user_id from public.profiles p
        where p.deleted_at is not null and p.deleted_at < cutoff
      )
      or job_id in (
        select j.id from public.jobs j
        where j.deleted_at is not null and j.deleted_at < cutoff
      )
    );
  update public.budget_reservations set user_id = null
  where user_id is not null
    and (
      user_id in (
        select p.user_id from public.profiles p
        where p.deleted_at is not null and p.deleted_at < cutoff
      )
      or job_id in (
        select j.id from public.jobs j
        where j.deleted_at is not null and j.deleted_at < cutoff
      )
    );

  return jsonb_build_object('bodies_deleted', bodies_deleted, 'cutoff', cutoff);
end;
$$;

create or replace function public.anonymize_user(target_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.job_bodies b
  using public.jobs j
  where b.job_id = j.id and j.user_id = target_user;

  update public.jobs
  set user_id = null, deleted_at = now(), status = 'deleted', updated_at = now()
  where user_id = target_user;

  update public.events set user_id = null where user_id = target_user;
  update public.credit_ledger set user_id = null where user_id = target_user;
  update public.budget_reservations set user_id = null where user_id = target_user;
  delete from public.launch_alerts where user_id = target_user;
  update public.profiles set deleted_at = now() where user_id = target_user;
end;
$$;

revoke all on function public.purge_expired_bodies(integer) from public, anon, authenticated;
revoke all on function public.anonymize_user(uuid) from public, anon, authenticated;
grant execute on function public.purge_expired_bodies(integer) to service_role;
grant execute on function public.anonymize_user(uuid) to service_role;
