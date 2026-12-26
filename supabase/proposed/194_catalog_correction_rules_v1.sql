-- PROPUESTA. No aplicar sin autorización posterior.
-- Fase 5.4: correcciones manuales, ejemplos y reglas con alcance.
-- No entrena modelos externos. Una corrección no crea una regla universal.

begin;

create table if not exists public.ff_catalog_classification_corrections (
  id uuid primary key default gen_random_uuid(),
  product_id text,
  product_name text not null,
  brand text,
  laboratory text,
  range_name text,
  field_name text not null check (field_name in ('category', 'subcategory', 'productType')),
  previous_value text,
  new_value text,
  evidence text,
  author_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.ff_catalog_classification_examples (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null references public.ff_catalog_classification_corrections(id),
  status text not null default 'recorded' check (status in ('recorded', 'discarded')),
  created_at timestamptz not null default now()
);

create table if not exists public.ff_catalog_classification_rules (
  id uuid primary key default gen_random_uuid(),
  example_id uuid not null references public.ff_catalog_classification_examples(id),
  scope text not null check (scope in ('product', 'range', 'brand', 'laboratory', 'general')),
  scope_value text,
  field_name text not null,
  new_value text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'inactive', 'reverted')),
  author_id uuid,
  reason text,
  created_at timestamptz not null default now(),
  constraint ff_catalog_classification_rules_general_reason
    check (scope <> 'general' or (reason is not null and btrim(reason) <> ''))
);

alter table public.ff_catalog_classification_corrections enable row level security;
alter table public.ff_catalog_classification_examples enable row level security;
alter table public.ff_catalog_classification_rules enable row level security;

commit;
