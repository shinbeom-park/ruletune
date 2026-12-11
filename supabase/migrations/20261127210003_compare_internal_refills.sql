create table public.compare_internal_refills (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted integer not null check (granted > 0)
);

alter table public.compare_internal_refills enable row level security;
revoke all on public.compare_internal_refills from public, anon, authenticated;

create function public.compare_internal_free_turns(
  p_user uuid, p_free integer, p_bonus integer
)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_used integer;
  v_extra integer;
  v_bonus integer;
begin
  -- Share the existing lock with acknowledgement and admission.
  perform pg_advisory_xact_lock(61127, 1);
  select count(*) into v_used from public.compare_turns
    where user_id = p_user and status = 'committed';
  select coalesce((
    select granted from public.compare_internal_refills where user_id = p_user
  ), 0) into v_extra;
  select case when exists (
    select 1 from public.compare_surveys where user_id = p_user
  ) then p_bonus else 0 end into v_bonus;
  if v_used >= p_free + v_extra + v_bonus then
    v_extra := v_extra + p_free;
    insert into public.compare_internal_refills (user_id, granted) values (p_user, v_extra)
      on conflict (user_id) do update set granted = excluded.granted;
  end if;
  return p_free + v_extra;
end;
$$;

revoke all on function public.compare_internal_free_turns(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.compare_internal_free_turns(uuid, integer, integer)
  to service_role;
