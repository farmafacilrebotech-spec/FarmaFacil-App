-- Arnés mínimo para aplicar 107 fuera de staging y producción.
-- No es una migración de la aplicación.

create schema if not exists auth;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end $$;

grant usage on schema public to authenticated, service_role;

create table if not exists public.pharmacies (
  id uuid primary key,
  name text not null
);

create table if not exists public.profiles (
  id uuid primary key
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique
);

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles (id),
  permission_id uuid not null references public.permissions (id),
  primary key (role_id, permission_id)
);

create table if not exists public.pharmacy_memberships (
  pharmacy_id uuid not null references public.pharmacies (id),
  profile_id uuid not null references public.profiles (id),
  role_id uuid not null references public.roles (id),
  status text not null,
  primary key (pharmacy_id, profile_id)
);

create table if not exists public.platform_permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique
);

create table if not exists public.platform_roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique
);

create table if not exists public.platform_role_permissions (
  platform_role_id uuid not null references public.platform_roles (id),
  platform_permission_id uuid not null references public.platform_permissions (id),
  primary key (platform_role_id, platform_permission_id)
);

create table if not exists public.platform_user_roles (
  profile_id uuid not null references public.profiles (id),
  platform_role_id uuid not null references public.platform_roles (id),
  primary key (profile_id, platform_role_id)
);

create table if not exists public.ff_master_catalog_products (
  id text primary key,
  generic_product_type text not null
);

create table if not exists public.pharmacy_products (
  id uuid primary key,
  pharmacy_id uuid not null references public.pharmacies (id),
  name text not null,
  price numeric(12, 2) not null default 0,
  stock integer not null default 0
);

create or replace function public.ff_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.ff_has_platform_permission(p_permission_key text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.platform_user_roles pur
    inner join public.platform_role_permissions prp
      on prp.platform_role_id = pur.platform_role_id
    inner join public.platform_permissions pp
      on pp.id = prp.platform_permission_id
    where pur.profile_id = (select auth.uid())
      and pp.key = p_permission_key
  );
$$;

create or replace function public.ff_has_pharmacy_permission(
  p_pharmacy_id uuid,
  p_permission_key text
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select
    p_pharmacy_id is not null
    and exists (
      select 1
      from public.pharmacy_memberships m
      inner join public.role_permissions rp on rp.role_id = m.role_id
      inner join public.permissions p on p.id = rp.permission_id
      where m.pharmacy_id = p_pharmacy_id
        and m.profile_id = (select auth.uid())
        and m.status = 'active'
        and p.key = p_permission_key
    );
$$;

insert into public.ff_master_catalog_products (id, generic_product_type)
select 'FF-GEN-' || lpad(n::text, 3, '0'), 'Tipo sintético ' || n::text
from generate_series(1, 100) as n
on conflict (id) do nothing;

insert into public.permissions (key)
values ('catalog.view'), ('catalog.manage'), ('catalog.stock.update')
on conflict (key) do nothing;

insert into public.roles (key)
values ('PHARMACY_OWNER')
on conflict (key) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.key = 'PHARMACY_OWNER'
  and p.key in ('catalog.view', 'catalog.manage', 'catalog.stock.update')
on conflict do nothing;

insert into public.platform_permissions (key)
values ('platform.pharmacies.read'), ('platform.pharmacies.write')
on conflict (key) do nothing;

insert into public.platform_roles (key)
values ('PLATFORM_SUPERADMIN')
on conflict (key) do nothing;

insert into public.platform_role_permissions (platform_role_id, platform_permission_id)
select r.id, p.id
from public.platform_roles r
cross join public.platform_permissions p
where r.key = 'PLATFORM_SUPERADMIN'
on conflict do nothing;
