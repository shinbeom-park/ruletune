-- Local/CI only. Real Supabase already has auth.users and roles.
-- Do not apply this file to a hosted project.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select null::uuid;
$$;

-- pgTAP 없이 rls_revoke.sql의 throws_ok(sql, sqlstate)를 돌리기 위한 스텁.
create or replace function public.throws_ok(sql text, expected_sqlstate text)
returns text
language plpgsql
as $$
begin
  begin
    execute sql;
  exception
    when others then
      if sqlstate = expected_sqlstate then
        return 'ok';
      end if;
      raise exception 'throws_ok: got %, expected % (% )', sqlstate, expected_sqlstate, sqlerrm;
  end;
  raise exception 'throws_ok: statement succeeded, expected sqlstate %', expected_sqlstate;
end;
$$;

grant execute on function public.throws_ok(text, text) to anon, authenticated, public;
