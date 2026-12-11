begin;

truncate public.budget_reservations;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'Owner@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'reviewer@example.test'),
  ('00000000-0000-4000-8000-000000000003', 'user@example.test');

set local role service_role;

do $$
declare
  u uuid := '00000000-0000-4000-8000-000000000001';
  other_user uuid := '00000000-0000-4000-8000-000000000002';
  request_id uuid := gen_random_uuid();
  old_attempt uuid := gen_random_uuid();
  new_attempt uuid := gen_random_uuid();
  v_reservation uuid;
  v_test_request uuid;
  v_test_attempt uuid;
  v_internal_free integer;
begin
  if public.compare_account(u, 1, 5, 5)->>'remaining' is distinct from '5' then
    raise exception 'five free turns on admission';
  end if;
  if public.compare_account(other_user, 1, 5, 5)->>'error' is distinct from 'capacity_closed' then
    raise exception 'admission must enforce capacity';
  end if;
  if not public.mark_compare_activity(u, 'submitted')
    or public.mark_compare_activity(u, 'submitted')
    or public.mark_compare_activity(u, 'copied') then
    raise exception 'record one submission and ignore copies before comparison';
  end if;
  if public.begin_compare_turn(u, request_id, old_attempt, 1, 5, 5)->>'remaining' is distinct from '5'
    or public.ack_compare_turn(u, request_id, old_attempt, 1, 5, 5)->>'error' is distinct from 'conflict'
    or public.begin_compare_turn(u, gen_random_uuid(), new_attempt, 1, 5, 5)->>'error' is distinct from 'conflict' then
    raise exception 'only one pending turn and no charge before ready';
  end if;
  if not public.finish_compare_turn(u, request_id, old_attempt, false)
    or public.compare_account(u, 1, 5, 5)->>'remaining' is distinct from '5' then
    raise exception 'a failed comparison must not charge a turn';
  end if;
  if public.begin_compare_turn(u, request_id, new_attempt, 1, 5, 5)->>'remaining' is distinct from '5'
    or public.finish_compare_turn(u, request_id, old_attempt, true)
    or not public.finish_compare_turn(u, request_id, new_attempt, true) then
    raise exception 'only the current attempt may create a receipt';
  end if;
  if public.ack_compare_turn(u, request_id, old_attempt, 1, 5, 5)->>'error' is distinct from 'conflict'
    or public.ack_compare_turn(u, request_id, new_attempt, 1, 5, 5)->>'remaining' is distinct from '4'
    or public.ack_compare_turn(u, request_id, new_attempt, 1, 5, 5)->>'remaining' is distinct from '4' then
    raise exception 'acknowledgement consumes one turn exactly once';
  end if;
  if not public.mark_compare_activity(u, 'copied')
    or public.mark_compare_activity(u, 'copied')
    or public.compare_beta_metrics(other_user)->>'copied' is distinct from '1'
    or public.compare_beta_metrics(u)->>'copied' is distinct from '0' then
    raise exception 'count one copy after comparison and exclude the owner';
  end if;
  if public.submit_compare_survey(u, 'after_decision', 4, null, 1, 5, 5)->>'remaining' is distinct from '9'
    or public.submit_compare_survey(u, 'turn_limit', 4, null, 1, 5, 5)->>'remaining' is distinct from '9' then
    raise exception 'survey must grant one bonus per account';
  end if;
  if public.set_compare_alerts(u, true, 1, 5, 5)->>'alertsOptIn' is distinct from 'true'
    or public.set_compare_alerts(u, false, 1, 5, 5)->>'alertsOptIn' is distinct from 'false' then
    raise exception 'alert opt-in must support withdrawal';
  end if;
  if public.compare_account(other_user, 3, 3, 5)->>'remaining' is distinct from '3' then
    raise exception 'a regular account starts with three free turns';
  end if;
  for turn_number in 1..3 loop
    v_test_request := gen_random_uuid();
    v_test_attempt := gen_random_uuid();
    perform public.begin_compare_turn(other_user, v_test_request, v_test_attempt, 3, 3, 5);
    perform public.finish_compare_turn(other_user, v_test_request, v_test_attempt, true);
    if public.ack_compare_turn(other_user, v_test_request, v_test_attempt, 3, 3, 5)->>'remaining'
        is distinct from (3 - turn_number)::text then
      raise exception 'each displayed pair consumes one of the three free turns';
    end if;
  end loop;
  if public.begin_compare_turn(other_user, gen_random_uuid(), gen_random_uuid(), 3, 3, 5)->>'error'
      is distinct from 'turn_limit'
    or public.submit_compare_survey(other_user, 'turn_limit', 2, null, 3, 3, 5)->>'remaining'
      is distinct from '5'
    or public.submit_compare_survey(other_user, 'after_decision', 2, null, 3, 3, 5)->>'remaining'
      is distinct from '5' then
    raise exception 'block the fourth free turn and grant the five-turn bonus once';
  end if;
  perform public.set_compare_alerts(u, true, 3, 5, 5);
  perform public.submit_compare_survey(
    '00000000-0000-4000-8000-000000000003', 'after_decision', 5, null, 3, 5, 5
  );
  if public.compare_beta_audience_metrics(array['owner@example.test', 'reviewer@example.test'])
      is distinct from '{"joined":1,"submitted":0,"compared":0,"copied":0,"alerts":0,"ratings":1,"average":5}'::jsonb then
    raise exception 'exclude every configured internal account from all adoption metrics';
  end if;

  for turn_number in 1..10 loop
    v_internal_free := public.compare_internal_free_turns(u, 5, 5);
    v_test_request := gen_random_uuid();
    v_test_attempt := gen_random_uuid();
    perform public.begin_compare_turn(u, v_test_request, v_test_attempt, 3, v_internal_free, 5);
    if not public.finish_compare_turn(u, v_test_request, v_test_attempt, true) then
      raise exception 'an internal account can continue comparing after refill';
    end if;
    perform public.ack_compare_turn(u, v_test_request, v_test_attempt, 3, v_internal_free, 5);
  end loop;
  if public.compare_internal_free_turns(u, 5, 5) is distinct from 10
    or public.compare_internal_free_turns(u, 5, 5) is distinct from 10
    or public.compare_account(u, 3, 10, 5)->>'remaining' is distinct from '4' then
    raise exception 'internal refill grants one batch and preserves the survey bonus';
  end if;
  v_reservation := (public.reserve_budget(null, u, 'generate', 100, 0)->>'reservation_id')::uuid;
  perform public.settle_budget(v_reservation, 100, true);
  v_reservation := (public.reserve_compare_budget(u, 4400, 4500)->>'reservation_id')::uuid;
  if v_reservation is null
    or public.reserve_compare_budget(u, 1, 4500)->>'error' is distinct from 'budget_temporarily_blocked' then
    raise exception 'budget holds must block competing reservations';
  end if;
  perform public.settle_budget(v_reservation, 4400, true);
  if public.reserve_compare_budget(u, 1, 4500)->>'error' is distinct from 'budget_hard_stop' then
    raise exception 'settled spend must enforce compare cap';
  end if;
end;
$$;

set local role authenticated;
select public.throws_ok($$select * from public.compare_members$$, '42501');
select public.throws_ok(
  $$select public.compare_account('00000000-0000-4000-8000-000000000001', 1, 5, 5)$$, '42501'
);

select public.throws_ok(
  $$select public.compare_beta_audience_metrics(array['owner@example.test'])$$, '42501'
);

select public.throws_ok(
  $$select public.compare_internal_free_turns('00000000-0000-4000-8000-000000000001', 5, 5)$$,
  '42501'
);

rollback;
