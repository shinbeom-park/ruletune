begin;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');

create or replace function auth.uid()
returns uuid language sql stable
as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
grant usage on schema auth to authenticated;

set local role service_role;

insert into public.compare_turns (user_id, request_id, status) values
  ('00000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'pending'),
  ('00000000-0000-4000-8000-000000000002', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'pending');

update public.compare_turns
set status = 'committed', finalized_at = now()
where user_id = '00000000-0000-4000-8000-000000000001';

select public.throws_ok(
  $$insert into public.compare_turns (user_id, request_id, status)
    values ('00000000-0000-4000-8000-000000000001', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'pending')$$,
  '23505'
);

select public.throws_ok(
  $$update public.compare_turns set status = 'released'
    where user_id = '00000000-0000-4000-8000-000000000002'$$,
  '23514'
);

insert into public.compare_surveys (user_id, source, stars)
values ('00000000-0000-4000-8000-000000000001', 'after_copy', 5);

select public.throws_ok(
  $$insert into public.compare_surveys (user_id, source, stars)
    values ('00000000-0000-4000-8000-000000000001', 'turn_limit', 4)$$,
  '23505'
);

select public.throws_ok(
  $$insert into public.compare_surveys (user_id, source, stars)
    values ('00000000-0000-4000-8000-000000000002', 'after_copy', 6)$$,
  '23514'
);

set local role authenticated;

do $$
begin
  if (select array_agg(status) from public.compare_turns)
    is distinct from array['committed']::text[] then
    raise exception 'authenticated must see only their own compare turns';
  end if;
end
$$;

select public.throws_ok($$update public.compare_turns set status = 'committed'$$, '42501');
select public.throws_ok($$select * from public.compare_surveys$$, '42501');

set local role anon;

select public.throws_ok($$select * from public.compare_turns$$, '42501');
select public.throws_ok($$select * from public.compare_surveys$$, '42501');

rollback;
