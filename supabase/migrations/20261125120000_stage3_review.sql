-- Stage 3 review: atomic RPCs, KST daily cap, wait expiry, stale capture.
-- Every security definer function revokes execute from public, anon, authenticated.

alter table public.jobs
  add column if not exists system_failed boolean not null default false;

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

drop function if exists public.reserve_budget(uuid, uuid, text, integer);

create or replace function public.reserve_budget(
  p_job uuid,
  p_user uuid,
  p_kind text,
  p_est integer,
  p_min integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state public.budget_state%rowtype;
  v_spent integer;
  v_held integer;
  v_remaining integer;
  v_min integer := greatest(coalesce(p_min, 60), 0);
  v_id uuid;
begin
  if p_kind not in ('analysis', 'explain', 'generate', 'retry') then
    raise exception 'invalid_kind';
  end if;
  if p_est is null or p_est < 0 then
    raise exception 'invalid_est';
  end if;

  select * into v_state from public.budget_state where id = 1 for update;
  select coalesce(sum(spent_krw), 0) into v_spent
    from public.budget_reservations where status = 'captured';
  select coalesce(sum(reserved_krw), 0) into v_held
    from public.budget_reservations where status = 'held';
  v_remaining := greatest(v_state.limit_krw - v_spent - v_held, 0);

  if v_state.hard_stop_active or v_spent >= v_state.limit_krw then
    if not v_state.hard_stop_active then
      update public.budget_state
      set hard_stop_active = true,
          hard_stop_at = now(),
          hard_stop_reason = 'cap_reached'
      where id = 1;
    end if;
    return jsonb_build_object(
      'ok', false,
      'kind', 'hard_stop',
      'spent_krw', v_spent,
      'reserved_krw', v_held,
      'remaining_krw', v_remaining,
      'limit_krw', v_state.limit_krw,
      'hard_stop_active', true
    );
  end if;

  if v_held = 0 and v_remaining < v_min then
    update public.budget_state
    set hard_stop_active = true,
        hard_stop_at = now(),
        hard_stop_reason = 'cap_reached'
    where id = 1;
    return jsonb_build_object(
      'ok', false,
      'kind', 'hard_stop',
      'spent_krw', v_spent,
      'reserved_krw', v_held,
      'remaining_krw', v_remaining,
      'limit_krw', v_state.limit_krw,
      'hard_stop_active', true
    );
  end if;

  if v_remaining < p_est then
    return jsonb_build_object(
      'ok', false,
      'kind', 'temporary',
      'spent_krw', v_spent,
      'reserved_krw', v_held,
      'remaining_krw', v_remaining,
      'limit_krw', v_state.limit_krw,
      'hard_stop_active', false
    );
  end if;

  insert into public.budget_reservations (
    user_id, job_id, call_kind, reserved_krw, spent_krw, status, provider_called
  ) values (
    p_user, p_job, p_kind, p_est, 0, 'held', false
  ) returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'reservation_id', v_id,
    'reserved_krw', p_est,
    'spent_krw', v_spent,
    'reserved_held_krw', v_held + p_est,
    'remaining_krw', v_remaining - p_est,
    'limit_krw', v_state.limit_krw,
    'hard_stop_active', false
  );
end;
$$;

create or replace function public.settle_budget(
  p_id uuid,
  p_spent integer,
  p_called boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.budget_reservations%rowtype;
  v_spent integer;
  v_limit integer;
begin
  select * into v_row
  from public.budget_reservations
  where id = p_id
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_row.status = 'released' and p_called then
    update public.budget_reservations
    set spent_krw = greatest(coalesce(p_spent, 0), 0),
        status = 'captured',
        provider_called = true,
        settled_at = now()
    where id = p_id;
  elsif v_row.status <> 'held' then
    return jsonb_build_object('ok', true, 'idempotent', true);
  else
    update public.budget_reservations
    set spent_krw = case when p_called then greatest(coalesce(p_spent, 0), 0) else 0 end,
        status = case when p_called then 'captured' else 'released' end,
        provider_called = p_called,
        settled_at = now()
    where id = p_id;
  end if;

  select coalesce(sum(spent_krw), 0) into v_spent
    from public.budget_reservations where status = 'captured';
  select limit_krw into v_limit from public.budget_state where id = 1;

  if v_spent >= v_limit then
    update public.budget_state
    set hard_stop_active = true,
        hard_stop_at = coalesce(hard_stop_at, now()),
        hard_stop_reason = coalesce(hard_stop_reason, 'cap_reached')
    where id = 1;
  end if;

  return jsonb_build_object('ok', true, 'spent_krw', v_spent);
end;
$$;

drop function if exists public.begin_generation(uuid, uuid);

create or replace function public.begin_generation(
  p_job uuid,
  p_user uuid,
  p_calls integer
)
returns setof public.jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_calls is null or p_calls < 1 then
    raise exception 'invalid_calls';
  end if;
  return query
  update public.jobs
  set status = 'generating',
      ai_call_count = ai_call_count + p_calls,
      updated_at = now()
  where id = p_job
    and user_id = p_user
    and status in ('asking', 'failed')
    and ai_call_count + p_calls <= 4
    and deleted_at is null
    and wait_expires_at > now()
  returning *;
end;
$$;

create or replace function public.complete_job(
  p_job uuid,
  p_user uuid,
  p_final text,
  p_reason text,
  p_result_kind text,
  p_answers jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.jobs%rowtype;
  v_balance integer;
  v_remaining integer;
  v_updated integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));
  if p_result_kind not in ('changed', 'kept') then
    raise exception 'invalid_result_kind';
  end if;
  if p_final is null or length(btrim(p_final)) = 0 then
    raise exception 'empty_body';
  end if;

  select * into v_job from public.jobs
  where id = p_job
    and user_id = p_user
    and status = 'generating'
    and deleted_at is null
  for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'conflict');
  end if;

  select coalesce(sum(delta), 0) into v_balance
  from public.credit_ledger
  where user_id = p_user;

  if v_balance <= 0 then
    return jsonb_build_object('ok', false, 'code', 'no_credit');
  end if;

  insert into public.credit_ledger (user_id, delta, reason, job_id, idempotency_key)
  values (p_user, -1, 'job_success_debit', p_job, 'debit:' || p_job::text)
  on conflict (idempotency_key) do nothing;

  update public.job_bodies
  set answers_json = coalesce(p_answers, '{}'::jsonb),
      final_masked = p_final,
      reason_text = p_reason,
      result_kind = p_result_kind,
      updated_at = now()
  where job_id = p_job;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'save_failed';
  end if;

  update public.jobs
  set status = 'completed', updated_at = now()
  where id = p_job and user_id = p_user;

  update public.profiles
  set first_success_at = coalesce(first_success_at, now())
  where user_id = p_user;

  select coalesce(sum(delta), 0) into v_remaining
  from public.credit_ledger
  where user_id = p_user;

  return jsonb_build_object('ok', true, 'remaining', v_remaining);
end;
$$;

create or replace function public.create_job_checked(
  p_user uuid,
  p_target text,
  p_original text,
  p_chars integer,
  p_wait timestamptz,
  p_questions jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_job public.jobs%rowtype;
begin
  if p_target not in ('chatgpt', 'claude') then
    raise exception 'invalid_target';
  end if;
  perform pg_advisory_xact_lock(hashtext(p_user::text));

  select count(*) into v_count
  from public.jobs
  where user_id = p_user
    and status in ('asking', 'queued', 'generating')
    and deleted_at is null
    and wait_expires_at > now();
  if v_count >= 1 then
    return jsonb_build_object('ok', false, 'code', 'in_progress');
  end if;

  select count(*) into v_count
  from public.jobs
  where user_id = p_user
    and timezone('Asia/Seoul', created_at)::date
      = timezone('Asia/Seoul', now())::date
    and coalesce(system_failed, false) = false;

  if v_count >= 3 then
    return jsonb_build_object('ok', false, 'code', 'daily_cap');
  end if;

  insert into public.jobs (
    user_id, target_service, status, original_char_count, wait_expires_at
  ) values (
    p_user, p_target, 'asking', coalesce(p_chars, 0), p_wait
  ) returning * into v_job;

  insert into public.job_bodies (job_id, original_masked, questions_json)
  values (v_job.id, p_original, coalesce(p_questions, '[]'::jsonb));

  return jsonb_build_object('ok', true, 'job_id', v_job.id);
end;
$$;

create or replace function public.expire_waiting_jobs()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_released integer;
begin
  update public.jobs
  set status = 'failed', updated_at = now()
  where status = 'generating'
    and deleted_at is null
    and updated_at < now() - interval '10 minutes';

  select coalesce(array_agg(id), '{}') into v_ids
  from public.jobs
  where wait_expires_at is not null
    and wait_expires_at <= now()
    and status in ('asking', 'queued')
    and deleted_at is null;

  update public.jobs
  set status = 'expired', updated_at = now()
  where id = any (v_ids);

  update public.budget_reservations
  set status = 'released',
      spent_krw = 0,
      settled_at = now()
  where job_id = any (v_ids)
    and status = 'held';
  get diagnostics v_released = row_count;

  return jsonb_build_object(
    'expired_ids', to_jsonb(v_ids),
    'released', coalesce(v_released, 0)
  );
end;
$$;

create or replace function public.capture_stale_reservations()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_captured integer;
  v_spent integer;
  v_limit integer;
begin
  update public.budget_reservations
  set status = 'captured',
      spent_krw = reserved_krw,
      provider_called = true,
      settled_at = now()
  where status = 'held'
    and created_at < now() - interval '10 minutes';
  get diagnostics v_captured = row_count;

  select coalesce(sum(spent_krw), 0) into v_spent
    from public.budget_reservations where status = 'captured';
  select limit_krw into v_limit from public.budget_state where id = 1;
  if v_spent >= v_limit then
    update public.budget_state
    set hard_stop_active = true,
        hard_stop_at = coalesce(hard_stop_at, now()),
        hard_stop_reason = coalesce(hard_stop_reason, 'cap_reached')
    where id = 1;
  end if;

  return jsonb_build_object('captured', coalesce(v_captured, 0));
end;
$$;

revoke all on function public.purge_expired_bodies(integer) from public, anon, authenticated;
revoke all on function public.anonymize_user(uuid) from public, anon, authenticated;
revoke all on function public.reserve_budget(uuid, uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.settle_budget(uuid, integer, boolean) from public, anon, authenticated;
revoke all on function public.begin_generation(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.complete_job(uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.create_job_checked(uuid, text, text, integer, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.expire_waiting_jobs() from public, anon, authenticated;
revoke all on function public.capture_stale_reservations() from public, anon, authenticated;

grant execute on function public.purge_expired_bodies(integer) to service_role;
grant execute on function public.anonymize_user(uuid) to service_role;
grant execute on function public.reserve_budget(uuid, uuid, text, integer, integer) to service_role;
grant execute on function public.settle_budget(uuid, integer, boolean) to service_role;
grant execute on function public.begin_generation(uuid, uuid, integer) to service_role;
grant execute on function public.complete_job(uuid, uuid, text, text, text, jsonb) to service_role;
grant execute on function public.create_job_checked(uuid, text, text, integer, timestamptz, jsonb) to service_role;
grant execute on function public.expire_waiting_jobs() to service_role;
grant execute on function public.capture_stale_reservations() to service_role;
