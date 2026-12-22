-- Fixture exclusivo de la base histórica. No forma parte de la instalación limpia.
do $$
begin
  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'isolated_staff_fixture_refuses_other_database' using errcode = '42501';
  end if;
  if current_setting('ff.catalog_fixture', true) is distinct from 'cuentas-locales' then
    raise exception 'isolated_staff_fixture_requires_explicit_fixture' using errcode = '42501';
  end if;
end $$;

create table if not exists public.ff_isolated_staff_accounts (
  profile_id uuid primary key references public.profiles (id),
  email text not null,
  password_hash text not null,
  full_name text not null,
  constraint ff_isolated_staff_email_chk check (position('@' in lower(email)) > 1)
);

create unique index if not exists ff_isolated_staff_email_uidx
  on public.ff_isolated_staff_accounts (lower(email));

revoke all on table public.ff_isolated_staff_accounts from public;
revoke all on table public.ff_isolated_staff_accounts from authenticated;

create or replace function public.ff_isolated_staff_lookup(p_email text)
returns table (
  profile_id uuid,
  password_hash text,
  full_name text,
  email text,
  is_superadmin boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    account.profile_id,
    account.password_hash,
    account.full_name,
    account.email,
    exists (
      select 1
      from public.platform_user_roles assignment
      join public.platform_roles role on role.id = assignment.platform_role_id
      where assignment.profile_id = account.profile_id
        and role.key = 'PLATFORM_SUPERADMIN'
    )
  from public.ff_isolated_staff_accounts account
  where lower(account.email) = lower(btrim(p_email));
$$;

create or replace function public.ff_isolated_staff_session(p_profile_id uuid)
returns table (
  profile_id uuid,
  full_name text,
  email text,
  is_superadmin boolean
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    account.profile_id,
    account.full_name,
    account.email,
    exists (
      select 1
      from public.platform_user_roles assignment
      join public.platform_roles role on role.id = assignment.platform_role_id
      where assignment.profile_id = account.profile_id
        and role.key = 'PLATFORM_SUPERADMIN'
    )
  from public.ff_isolated_staff_accounts account
  where account.profile_id = p_profile_id;
$$;

revoke all on function public.ff_isolated_staff_lookup(text) from public;
revoke all on function public.ff_isolated_staff_session(uuid) from public;
revoke all on function public.ff_isolated_staff_lookup(text) from authenticated;
revoke all on function public.ff_isolated_staff_session(uuid) from authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ff_catalog_app') then
    create role ff_catalog_app login nobypassrls;
  end if;
  execute 'grant authenticated to ff_catalog_app';
  execute 'grant usage on schema public to ff_catalog_app';
  execute 'grant execute on function public.ff_isolated_staff_lookup(text) to ff_catalog_app';
  execute 'grant execute on function public.ff_isolated_staff_session(uuid) to ff_catalog_app';
end $$;
