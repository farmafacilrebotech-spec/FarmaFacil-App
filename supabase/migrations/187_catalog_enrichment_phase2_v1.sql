-- 187_catalog_enrichment_phase2_v1.sql
-- Fase 2 del importador: PVPR de fabricante, referencias sin CN,
-- recortes, candidatos web y panel de cobertura.
-- No reutiliza 160–186. No publica. No escribe precio ni stock de farmacia.
-- No incorpora Hefame. No aplicar en producción.

do $$
begin
  if current_database() = 'farmafacil_cima_a1' then
    raise exception 'catalog_staging_refuses_historical_database'
      using errcode = '42501';
  end if;
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'staging-autorizado' then
    raise exception 'catalog_staging_requires_explicit_authorization'
      using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_staging_database_mismatch'
      using errcode = '42501';
  end if;
end $$;

alter table public.ff_catalog_commercial_refs
  add column if not exists purpose_text text,
  add column if not exists usage_text text;

create table if not exists public.ff_catalog_recommended_prices (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid not null references public.ff_catalog_commercial_refs (id) on delete cascade,
  amount numeric(12, 2) not null,
  currency text not null default 'EUR',
  price_kind text not null default 'manufacturer_pvpr',
  observed_on date not null default current_date,
  valid_until date,
  source_code text not null,
  source_url text,
  provenance text,
  created_at timestamptz not null default now(),
  constraint ff_catalog_recommended_prices_kind_chk check (price_kind = 'manufacturer_pvpr'),
  constraint ff_catalog_recommended_prices_amount_chk check (amount > 0),
  constraint ff_catalog_recommended_prices_currency_chk check (currency = 'EUR')
);

create unique index if not exists ff_catalog_recommended_prices_ref_uidx
  on public.ff_catalog_recommended_prices (commercial_ref_id, observed_on, source_code);

create table if not exists public.ff_catalog_web_candidates (
  id uuid primary key default gen_random_uuid(),
  commercial_ref_id uuid references public.ff_catalog_commercial_refs (id) on delete cascade,
  query_text text not null,
  source_rank text not null,
  source_url text not null,
  source_host text,
  observed_at timestamptz not null default now(),
  rights_status text not null default 'unreviewed',
  candidate_kind text not null,
  proposed_value text,
  confidence numeric(5, 4) not null default 0,
  review_status text not null default 'pending',
  notes text,
  constraint ff_catalog_web_candidates_rank_chk check (
    source_rank = any (array['maestro', 'laboratory_doc', 'manufacturer', 'authorized_distributor', 'public_review'])
  ),
  constraint ff_catalog_web_candidates_kind_chk check (
    candidate_kind = any (array['description', 'image', 'identifier', 'classification', 'synonym'])
  ),
  constraint ff_catalog_web_candidates_review_chk check (
    review_status = any (array['pending', 'approved', 'rejected'])
  )
);

create index if not exists ff_catalog_web_candidates_ref_idx
  on public.ff_catalog_web_candidates (commercial_ref_id, review_status);

alter table public.ff_catalog_doc_images
  add column if not exists original_image_id uuid references public.ff_catalog_doc_images (id) on delete set null,
  add column if not exists image_role text not null default 'original',
  add column if not exists page_label text,
  add column if not exists crop_confidence numeric(5, 4),
  add column if not exists crop_box jsonb;

alter table public.ff_catalog_doc_images
  drop constraint if exists ff_catalog_doc_images_role_chk;
alter table public.ff_catalog_doc_images
  add constraint ff_catalog_doc_images_role_chk check (
    image_role = any (array['original', 'crop'])
  );

alter table public.ff_catalog_recommended_prices enable row level security;
alter table public.ff_catalog_web_candidates enable row level security;

drop policy if exists ff_catalog_recommended_prices_select on public.ff_catalog_recommended_prices;
create policy ff_catalog_recommended_prices_select on public.ff_catalog_recommended_prices
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_recommended_prices_write on public.ff_catalog_recommended_prices;
create policy ff_catalog_recommended_prices_write on public.ff_catalog_recommended_prices
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

drop policy if exists ff_catalog_web_candidates_select on public.ff_catalog_web_candidates;
create policy ff_catalog_web_candidates_select on public.ff_catalog_web_candidates
  for select to authenticated using (public.ff_catalog_platform_read());
drop policy if exists ff_catalog_web_candidates_write on public.ff_catalog_web_candidates;
create policy ff_catalog_web_candidates_write on public.ff_catalog_web_candidates
  for all to authenticated
  using (public.ff_has_platform_permission('platform.pharmacies.write'))
  with check (public.ff_has_platform_permission('platform.pharmacies.write'));

grant select, insert, update, delete on table public.ff_catalog_recommended_prices to authenticated;
grant select, insert, update, delete on table public.ff_catalog_web_candidates to authenticated;

create or replace function public.ff_catalog_coverage_board()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_total integer;
  v_authorized integer;
  v_pending integer;
  v_generic integer;
  v_none integer;
  v_nodesc integer;
  v_nocat integer;
  v_nocn integer;
  v_review integer;
  v_complete integer;
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_master_read_forbidden' using errcode = '42501';
  end if;

  select count(*) into v_total from public.ff_catalog_commercial_refs;

  select count(*) into v_authorized
  from public.ff_catalog_commercial_refs r
  where exists (
    select 1 from public.ff_catalog_media m
    where m.commercial_ref_id = r.id
      and m.revoked_at is null
      and m.license_status = 'commercial_cleared'
      and (m.valid_until is null or m.valid_until >= current_date)
  );

  select count(*) into v_pending
  from public.ff_catalog_commercial_refs r
  where exists (
    select 1 from public.ff_catalog_media m
    where m.commercial_ref_id = r.id
      and m.revoked_at is null
      and m.license_status is distinct from 'commercial_cleared'
  )
  and not exists (
    select 1 from public.ff_catalog_media m
    where m.commercial_ref_id = r.id
      and m.revoked_at is null
      and m.license_status = 'commercial_cleared'
      and (m.valid_until is null or m.valid_until >= current_date)
  );

  v_generic := greatest(v_total - v_authorized - v_pending, 0);
  v_none := 0;

  select count(*) into v_nodesc
  from public.ff_catalog_commercial_refs
  where coalesce(btrim(description), '') = '';

  select count(*) into v_nocat
  from public.ff_catalog_commercial_refs
  where category_id is null and coalesce(btrim(family_label), '') = '';

  select count(*) into v_nocn
  from public.ff_catalog_commercial_refs r
  where not exists (
    select 1 from public.ff_catalog_identifiers i
    where i.commercial_ref_id = r.id and i.scheme = 'cn'
  );

  select count(*) into v_review
  from public.ff_catalog_doc_rows
  where status in ('review', 'conflict')
    and coalesce(review_action, '') = '';

  select count(*) into v_complete
  from public.ff_catalog_commercial_refs r
  where coalesce(btrim(r.display_name), '') <> ''
    and coalesce(btrim(r.description), '') <> ''
    and (r.category_id is not null or coalesce(btrim(r.family_label), '') <> '')
    and exists (select 1 from public.ff_catalog_identifiers i where i.commercial_ref_id = r.id and i.scheme = 'cn')
    and exists (
      select 1 from public.ff_catalog_media m
      where m.commercial_ref_id = r.id
        and m.revoked_at is null
        and m.license_status = 'commercial_cleared'
    );

  return jsonb_build_object(
    'total', v_total,
    'authorizedPhoto', v_authorized,
    'pendingPhoto', v_pending,
    'genericImage', v_generic,
    'noImage', v_none,
    'withoutDescription', v_nodesc,
    'withoutCategory', v_nocat,
    'withoutCn', v_nocn,
    'pendingReview', v_review,
    'completeSheets', v_complete,
    'coveragePct', case when v_total = 0 then 0 else round((v_complete::numeric * 100) / v_total, 2) end
  );
end;
$$;

revoke all on function public.ff_catalog_coverage_board() from public;
grant execute on function public.ff_catalog_coverage_board() to authenticated;

create or replace function public.ff_catalog_merge_cn_into_supplier_ref(
  p_ref_id uuid,
  p_cn text,
  p_ean text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_existing uuid;
  v_source uuid;
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'catalog_master_write_forbidden' using errcode = '42501';
  end if;
  if p_cn is null or p_cn !~ '^[0-9]{6}$' then
    raise exception 'catalog_cn_invalid';
  end if;

  select commercial_ref_id into v_existing
  from public.ff_catalog_identifiers
  where scheme = 'cn' and value = p_cn;

  if v_existing is not null and v_existing <> p_ref_id then
    return jsonb_build_object('status', 'review', 'reason', 'El CN ya pertenece a otra referencia.');
  end if;

  select id into v_source
  from public.ff_catalog_sources
  where code in ('laboratory', 'excel', 'distributor')
  order by case code when 'laboratory' then 0 when 'excel' then 1 else 2 end
  limit 1;

  if v_existing is null then
    insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
    values (p_ref_id, 'cn', p_cn, v_source);
  end if;

  if p_ean is not null and p_ean <> '' then
    insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
    values (p_ref_id, 'ean', p_ean, v_source)
    on conflict do nothing;
  end if;

  return jsonb_build_object('status', 'enriched', 'refId', p_ref_id, 'cn', p_cn);
end;
$$;

revoke all on function public.ff_catalog_merge_cn_into_supplier_ref(uuid, text, text) from public;
grant execute on function public.ff_catalog_merge_cn_into_supplier_ref(uuid, text, text) to authenticated;
