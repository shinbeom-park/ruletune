-- Run as authenticated/anon (NOT service_role). Expect SQLSTATE 42501
-- (permission denied) or 0 rows. pgTAP optional.
begin;

select throws_ok($$ select * from public.events $$, '42501');
select throws_ok(
  $$ insert into public.events(event_name, session_id) values ('job_completed', gen_random_uuid()) $$,
  '42501'
);
select throws_ok($$ select * from public.v_daily_funnel $$, '42501');
select throws_ok($$ select * from public.v_value_signals $$, '42501');
select throws_ok($$ select * from public.v_budget $$, '42501');
select throws_ok($$ select * from public.launch_alerts $$, '42501');
select throws_ok($$ select * from public.credit_ledger $$, '42501');
select throws_ok($$ select * from public.budget_reservations $$, '42501');
select throws_ok($$ select public.purge_expired_bodies(30) $$, '42501');
select throws_ok(
  $$ select public.anonymize_user('00000000-0000-4000-8000-000000000001') $$,
  '42501'
);

rollback;
