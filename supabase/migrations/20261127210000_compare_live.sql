create table public.compare_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  first_submitted_at timestamptz,
  first_post_compare_copy_at timestamptz,
  alerts_opt_in boolean not null default false,
  alerts_changed_at timestamptz
);

alter table public.compare_members enable row level security;
revoke all on public.compare_members from public, anon, authenticated;

alter table public.compare_turns
  add column attempt_id uuid,
  add column ready_at timestamptz;

-- Service-role functions take a shared transaction lock to serialize admissions,
-- turn creation, and awards across sessions of the same account.
create function public.compare_account(
  p_user uuid, p_capacity integer, p_free integer, p_bonus integer
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_survey boolean;
  v_alerts boolean;
  v_used integer;
begin
  perform pg_advisory_xact_lock(61127, 1);
  if not exists (select 1 from public.compare_members where user_id = p_user) then
    if (select count(*) from public.compare_members) >= p_capacity then
      return jsonb_build_object('error', 'capacity_closed');
    end if;
    insert into public.compare_members (user_id) values (p_user);
  end if;
  select exists (select 1 from public.compare_surveys where user_id = p_user)
    into v_survey;
  select count(*) into v_used from public.compare_turns
    where user_id = p_user and status = 'committed';
  select alerts_opt_in into v_alerts from public.compare_members where user_id = p_user;
  return jsonb_build_object(
    'remaining', greatest(p_free + case when v_survey then p_bonus else 0 end - v_used, 0),
    'surveySubmitted', v_survey,
    'alertsOptIn', v_alerts
  );
end;
$$;

create function public.set_compare_alerts(
  p_user uuid, p_opt_in boolean, p_capacity integer, p_free integer, p_bonus integer
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_state jsonb;
begin
  v_state := public.compare_account(p_user, p_capacity, p_free, p_bonus);
  if v_state ? 'error' then return v_state; end if;
  update public.compare_members set alerts_opt_in = p_opt_in, alerts_changed_at = now()
  where user_id = p_user and alerts_opt_in is distinct from p_opt_in;
  return public.compare_account(p_user, p_capacity, p_free, p_bonus);
end;
$$;

create function public.begin_compare_turn(
  p_user uuid, p_request uuid, p_attempt uuid, p_capacity integer, p_free integer, p_bonus integer
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_state jsonb;
begin
  v_state := public.compare_account(p_user, p_capacity, p_free, p_bonus);
  if v_state ? 'error' then return v_state; end if;
  update public.compare_turns set status = 'released', finalized_at = now()
    where user_id = p_user and status = 'pending'
      and created_at < now() - interval '5 minutes';
  if exists (
    select 1 from public.compare_turns where user_id = p_user
      and (status = 'pending' or (request_id = p_request and status = 'committed'))
  ) then
    return jsonb_build_object('error', 'conflict');
  end if;
  if (v_state->>'remaining')::integer = 0 then
    return jsonb_build_object('error', 'turn_limit');
  end if;
  insert into public.compare_turns (user_id, request_id, status, attempt_id)
    values (p_user, p_request, 'pending', p_attempt)
    on conflict (user_id, request_id) do update
      set status = 'pending', attempt_id = excluded.attempt_id,
          created_at = now(), ready_at = null, finalized_at = null;
  return v_state;
end;
$$;

create function public.finish_compare_turn(
  p_user uuid, p_request uuid, p_attempt uuid, p_ready boolean
) returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(61127, 1);
  update public.compare_turns
  set status = case when p_ready then 'pending' else 'released' end,
      ready_at = case when p_ready then now() else null end,
      finalized_at = case when p_ready then null else now() end
  where user_id = p_user and request_id = p_request and attempt_id = p_attempt
    and status = 'pending' and ready_at is null;
  return found;
end;
$$;

create function public.ack_compare_turn(
  p_user uuid, p_request uuid, p_attempt uuid, p_capacity integer, p_free integer, p_bonus integer
) returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(61127, 1);
  if not exists (
    select 1 from public.compare_turns where user_id = p_user and request_id = p_request
      and attempt_id = p_attempt and (status = 'committed' or (status = 'pending' and ready_at is not null))
  ) then
    return jsonb_build_object('error', 'conflict');
  end if;
  update public.compare_turns set status = 'committed', finalized_at = now()
    where user_id = p_user and request_id = p_request and status = 'pending';
  return public.compare_account(p_user, p_capacity, p_free, p_bonus);
end;
$$;

create function public.submit_compare_survey(
  p_user uuid, p_source text, p_stars integer, p_opinion text,
  p_capacity integer, p_free integer, p_bonus integer
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_state jsonb;
begin
  v_state := public.compare_account(p_user, p_capacity, p_free, p_bonus);
  if v_state ? 'error' then return v_state; end if;
  insert into public.compare_surveys (user_id, source, stars, liked)
    values (p_user, p_source, p_stars, p_opinion)
    on conflict (user_id) do nothing;
  return public.compare_account(p_user, p_capacity, p_free, p_bonus);
end;
$$;

-- Share the legacy budget lock and ledger so overlapping workloads see the same
-- holds and spend. Old traffic continues to use its existing budget policy.
create function public.reserve_compare_budget(p_user uuid, p_est integer, p_cap integer)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_state public.budget_state%rowtype;
  v_cap integer;
  v_spent bigint;
  v_held bigint;
begin
  select * into strict v_state from public.budget_state where id = 1 for update;
  v_cap := least(v_state.limit_krw, p_cap);
  select coalesce(sum(spent_krw), 0) into v_spent
    from public.budget_reservations where status = 'captured';
  select coalesce(sum(reserved_krw), 0) into v_held
    from public.budget_reservations where status = 'held';
  if v_state.hard_stop_active or v_spent + p_est > v_cap then
    return jsonb_build_object('error', 'budget_hard_stop');
  end if;
  if v_spent + v_held + p_est > v_cap then
    return jsonb_build_object('error', 'budget_temporarily_blocked');
  end if;
  return public.reserve_budget(null, p_user, 'generate', p_est, 0);
end;
$$;

create function public.mark_compare_activity(p_user uuid, p_activity text)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  if p_activity = 'submitted' then
    update public.compare_members set first_submitted_at = now()
      where user_id = p_user and first_submitted_at is null;
  elsif p_activity = 'copied' then
    update public.compare_members set first_post_compare_copy_at = now()
      where user_id = p_user and first_post_compare_copy_at is null
        and exists (select 1 from public.compare_turns where user_id = p_user and status = 'committed');
  else
    raise exception 'invalid_compare_activity';
  end if;
  return found;
end;
$$;

create function public.compare_beta_metrics(p_owner uuid)
returns jsonb
language sql security definer set search_path = public
as $$
  select jsonb_build_object(
    'joined', (select count(*) from public.compare_members where user_id <> p_owner),
    'submitted', (select count(*) from public.compare_members where user_id <> p_owner and first_submitted_at is not null),
    'compared', (select count(distinct user_id) from public.compare_turns where user_id <> p_owner and status = 'committed'),
    'copied', (select count(*) from public.compare_members where user_id <> p_owner and first_post_compare_copy_at is not null),
    'alerts', (select count(*) from public.compare_members where user_id <> p_owner and alerts_opt_in),
    'ratings', (select count(*) from public.compare_surveys where user_id <> p_owner),
    'average', (select round(avg(stars), 2) from public.compare_surveys where user_id <> p_owner)
  );
$$;

revoke all on function
  public.compare_account(uuid, integer, integer, integer),
  public.set_compare_alerts(uuid, boolean, integer, integer, integer),
  public.begin_compare_turn(uuid, uuid, uuid, integer, integer, integer),
  public.finish_compare_turn(uuid, uuid, uuid, boolean),
  public.ack_compare_turn(uuid, uuid, uuid, integer, integer, integer),
  public.submit_compare_survey(uuid, text, integer, text, integer, integer, integer),
  public.reserve_compare_budget(uuid, integer, integer),
  public.mark_compare_activity(uuid, text),
  public.compare_beta_metrics(uuid)
  from public, anon, authenticated;
grant execute on function
  public.compare_account(uuid, integer, integer, integer),
  public.set_compare_alerts(uuid, boolean, integer, integer, integer),
  public.begin_compare_turn(uuid, uuid, uuid, integer, integer, integer),
  public.finish_compare_turn(uuid, uuid, uuid, boolean),
  public.ack_compare_turn(uuid, uuid, uuid, integer, integer, integer),
  public.submit_compare_survey(uuid, text, integer, text, integer, integer, integer),
  public.reserve_compare_budget(uuid, integer, integer),
  public.mark_compare_activity(uuid, text),
  public.compare_beta_metrics(uuid)
  to service_role;
