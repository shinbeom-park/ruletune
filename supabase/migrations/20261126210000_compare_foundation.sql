-- Shared comparator data. API writes run through the service role.
create table public.compare_turns (
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  status text not null check (status in ('pending', 'committed', 'released')),
  created_at timestamptz not null default now(),
  finalized_at timestamptz,
  primary key (user_id, request_id),
  check ((status = 'pending') = (finalized_at is null))
);

create index compare_turns_user_status_idx
  on public.compare_turns (user_id, status);

-- The first submission is also the bonus record, so the two cannot diverge.
create table public.compare_surveys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  source text not null check (source in ('after_copy', 'turn_limit')),
  stars integer not null check (stars between 1 and 5),
  liked text check (char_length(liked) <= 500),
  lacked text check (char_length(lacked) <= 500),
  hoped text check (char_length(hoped) <= 500),
  submitted_at timestamptz not null default now()
);

alter table public.compare_turns enable row level security;
alter table public.compare_surveys enable row level security;

revoke all on table public.compare_turns from public, anon, authenticated;
revoke all on table public.compare_surveys from public, anon, authenticated;

grant select on table public.compare_turns to authenticated;
grant select, insert, update, delete on table public.compare_turns to service_role;
grant select, insert, delete on table public.compare_surveys to service_role;

create policy compare_turns_select_own
  on public.compare_turns for select to authenticated
  using ((select auth.uid()) = user_id);
