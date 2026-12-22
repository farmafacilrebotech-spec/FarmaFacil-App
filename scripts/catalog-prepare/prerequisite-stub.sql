-- Solo para una base vacía de ensayo cuyo nombre empieza por farmafacil_cima_prep_.
-- No sustituye el esquema de plataforma de STAGING ni el de la base histórica.

create extension if not exists pgcrypto;

do $$
begin
  if current_database() !~ '^farmafacil_cima_prep_[0-9]{8}$' then
    raise exception 'catalog_stub_refuses_unexpected_database' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
end $$;

create or replace function public.ff_has_platform_permission(permission_key text)
returns boolean
language sql
stable
as $$
  select session_user = 'postgres';
$$;

create or replace function public.ff_has_pharmacy_permission(p_pharmacy_id uuid, p_permission text)
returns boolean
language sql
stable
as $$
  select false;
$$;

create table if not exists public.ff_master_catalog_products (
  id text primary key,
  generic_product_type text not null
);

create table if not exists public.pharmacies (
  id uuid primary key
);

create table if not exists public.pharmacy_products (
  id uuid primary key
);
