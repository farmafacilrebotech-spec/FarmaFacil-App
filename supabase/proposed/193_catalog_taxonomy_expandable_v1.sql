-- PROPUESTA 193 — Taxonomía ampliable del Maestro.
-- NO APLICAR. Requiere autorización expresa de Pilar.
-- No crea categorías definitivas. No altera FF-GEN, farmacias ni producción.
-- Conserva ff_catalog_categories, ff_catalog_subcategories y alias existentes.

-- begin;

create table if not exists public.ff_catalog_product_types (
  id uuid primary key default gen_random_uuid(),
  subcategory_id uuid not null references public.ff_catalog_subcategories (id) on delete restrict,
  slug text not null,
  name text not null,
  status text not null default 'proposed'
    check (status in ('active', 'inactive', 'proposed')),
  generic_type_id text references public.ff_master_catalog_products (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (subcategory_id, slug)
);

create table if not exists public.ff_catalog_taxonomy_proposals (
  id uuid primary key default gen_random_uuid(),
  node_kind text not null check (node_kind in ('category', 'subcategory', 'product_type')),
  parent_slug text,
  proposed_name text not null,
  proposed_slug text not null,
  evidence text,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_by uuid,
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz
);

create table if not exists public.ff_catalog_taxonomy_audit (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('create', 'update', 'deactivate', 'reassign', 'propose')),
  node_kind text not null,
  node_id uuid,
  before_value jsonb,
  after_value jsonb,
  actor_id uuid,
  actor_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.ff_catalog_product_attributes (
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  attribute_key text not null check (attribute_key in (
    'purpose', 'application_zone', 'audience', 'skin_hair_type',
    'format', 'ingredients', 'related_needs', 'synonyms', 'search_terms'
  )),
  attribute_value text not null,
  provenance text not null,
  confidence numeric(5, 4),
  validated boolean not null default false,
  primary key (commercial_ref_id, attribute_key, attribute_value)
);

-- rollback;
