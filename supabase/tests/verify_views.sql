-- Runtime check: every aggregate view must be selectable after migrations.
-- Seed one reservation + event so v_budget_daily 서브쿼리가 실제로 돈다.
-- events.props에는 본문을 넣지 않는다.

insert into public.budget_reservations (
  call_kind, reserved_krw, spent_krw, status, provider_called
) values (
  'analysis', 80, 0, 'held', false
);

insert into public.events (event_name, session_id, props)
values ('job_completed', gen_random_uuid(), '{}'::jsonb);

select * from public.v_daily_funnel limit 1;
select * from public.v_value_signals limit 1;
select * from public.v_budget limit 1;
select * from public.v_budget_daily limit 1;
