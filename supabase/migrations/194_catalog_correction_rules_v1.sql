-- 194_catalog_correction_rules_v1.sql
-- Autorizada por Pilar el 26/12/2026 solo para STAGING. No aplicar en producción.
-- A. Correcciones manuales de clasificación y reglas con alcance limitado.
-- B. Edición de propuestas de taxonomía pendientes, con auditoría.
-- C. Historial de cambios de campos en las fichas de importación.
-- D. Bloqueo público de medicamentos por presentación (CN) según CIMA/AEMPS.
--    Solo añade bloqueos: el filtro público anterior sigue activo.
-- Una corrección queda como ejemplo: nunca crea ni aprueba una regla por sí sola.
-- No clasifica referencias del Maestro, no publica y no entrena modelos externos.
-- Reversión: supabase/proposed/194_catalog_correction_rules_v1.down.sql

do $$
begin
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'staging-autorizado' then
    raise exception 'catalog_staging_requires_explicit_authorization' using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_staging_database_mismatch' using errcode = '42501';
  end if;
end $$;

create table public.ff_catalog_classification_corrections (
  id uuid primary key default gen_random_uuid(),
  import_id uuid,
  row_id uuid,
  product_key text not null,
  product_name text not null,
  brand text,
  laboratory text,
  previous_value jsonb not null,
  new_value jsonb not null,
  evidence text,
  reason text,
  author_id uuid not null,
  author_name text not null,
  created_at timestamptz not null default now()
);

create table public.ff_catalog_classification_rules (
  id uuid primary key default gen_random_uuid(),
  correction_id uuid not null references public.ff_catalog_classification_corrections (id) on delete restrict,
  scope text not null check (scope in ('product', 'range', 'brand', 'laboratory', 'general')),
  scope_value text,
  name_condition text,
  new_value jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'inactive', 'reverted')),
  reason text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scope = 'general' or nullif(btrim(scope_value), '') is not null),
  check (scope in ('product', 'range') or nullif(btrim(name_condition), '') is not null),
  check (scope <> 'general' or nullif(btrim(reason), '') is not null)
);

create table public.ff_catalog_classification_rule_audit (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.ff_catalog_classification_rules (id) on delete restrict,
  previous_status text,
  new_status text not null,
  reason text,
  actor_id uuid not null,
  actor_name text not null,
  created_at timestamptz not null default now()
);

create index ff_catalog_classification_corrections_created_idx
  on public.ff_catalog_classification_corrections (created_at desc);
create index ff_catalog_classification_rules_status_idx
  on public.ff_catalog_classification_rules (status, created_at desc);

alter table public.ff_catalog_classification_corrections enable row level security;
alter table public.ff_catalog_classification_rules enable row level security;
alter table public.ff_catalog_classification_rule_audit enable row level security;

-- Sin políticas ni permisos directos: solo se accede mediante las funciones.
revoke all on public.ff_catalog_classification_corrections from public, anon, authenticated;
revoke all on public.ff_catalog_classification_rules from public, anon, authenticated;
revoke all on public.ff_catalog_classification_rule_audit from public, anon, authenticated;

create function public.ff_classification_actor_v1()
returns table (actor_id uuid, actor_name text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_has_platform_permission('platform.pharmacies.write') then
    raise exception 'classification_forbidden' using errcode = '42501';
  end if;
  actor_id := nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  if actor_id is null then
    raise exception 'classification_forbidden' using errcode = '42501';
  end if;
  select coalesce(nullif(btrim(p.full_name), ''), p.email, 'SuperAdmin') into actor_name
    from public.profiles p where p.id = actor_id;
  actor_name := coalesce(actor_name, 'SuperAdmin');
  return next;
end;
$$;

create function public.ff_classification_record_v1(
  p_import_id uuid, p_row_id uuid, p_product_key text, p_product_name text,
  p_brand text, p_laboratory text, p_previous jsonb, p_new jsonb,
  p_evidence text default null, p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_id uuid;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  if nullif(btrim(p_product_key), '') is null or nullif(btrim(p_product_name), '') is null then
    raise exception 'classification_product_required';
  end if;
  if p_new is null or p_previous is null or p_new = p_previous then
    raise exception 'classification_without_change';
  end if;
  insert into public.ff_catalog_classification_corrections (
    import_id, row_id, product_key, product_name, brand, laboratory,
    previous_value, new_value, evidence, reason, author_id, author_name
  ) values (
    p_import_id, p_row_id, btrim(p_product_key), btrim(p_product_name),
    nullif(btrim(p_brand), ''), nullif(btrim(p_laboratory), ''), p_previous, p_new,
    nullif(btrim(p_evidence), ''), nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name
  ) returning id into v_id;
  return v_id;
end;
$$;

create function public.ff_classification_rule_propose_v1(
  p_correction_id uuid, p_scope text, p_range text default null,
  p_name_condition text default null, p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_row public.ff_catalog_classification_corrections%rowtype;
  v_scope_value text;
  v_id uuid;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  select * into v_row from public.ff_catalog_classification_corrections where id = p_correction_id;
  if not found then raise exception 'classification_correction_missing'; end if;
  if not exists (
    select 1 from public.ff_catalog_categories c
     where c.name = v_row.new_value ->> 'category' and c.is_commercial and c.status = 'active'
  ) then
    raise exception 'classification_category_not_official';
  end if;
  v_scope_value := case p_scope
    when 'product' then v_row.product_key
    when 'range' then nullif(btrim(p_range), '')
    when 'brand' then v_row.brand
    when 'laboratory' then v_row.laboratory
    when 'general' then null
  end;
  if p_scope is null or p_scope not in ('product', 'range', 'brand', 'laboratory', 'general') then
    raise exception 'classification_scope';
  end if;
  if p_scope <> 'general' and v_scope_value is null then
    raise exception 'classification_scope_value_required';
  end if;
  if p_scope in ('brand', 'laboratory', 'general') and nullif(btrim(p_name_condition), '') is null then
    raise exception 'classification_condition_required';
  end if;
  if p_scope = 'general' and nullif(btrim(p_reason), '') is null then
    raise exception 'classification_reason_required';
  end if;
  insert into public.ff_catalog_classification_rules (
    correction_id, scope, scope_value, name_condition, new_value, reason, created_by
  ) values (
    v_row.id, p_scope, v_scope_value, nullif(btrim(p_name_condition), ''), v_row.new_value,
    nullif(btrim(p_reason), ''), v_actor.actor_id
  ) returning id into v_id;
  insert into public.ff_catalog_classification_rule_audit (rule_id, new_status, reason, actor_id, actor_name)
  values (v_id, 'pending', nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name);
  return v_id;
end;
$$;

create function public.ff_classification_rule_decide_v1(p_rule_id uuid, p_status text, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_current text;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  select status into v_current from public.ff_catalog_classification_rules where id = p_rule_id for update;
  if not found then raise exception 'classification_rule_missing'; end if;
  if not coalesce(
       (v_current = 'pending' and p_status in ('approved', 'rejected'))
    or (v_current = 'approved' and p_status in ('inactive', 'reverted'))
    or (v_current = 'inactive' and p_status in ('approved', 'reverted')), false) then
    raise exception 'classification_rule_transition';
  end if;
  update public.ff_catalog_classification_rules set status = p_status, updated_at = now() where id = p_rule_id;
  insert into public.ff_catalog_classification_rule_audit (rule_id, previous_status, new_status, reason, actor_id, actor_name)
  values (p_rule_id, v_current, p_status, nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name);
  return p_status;
end;
$$;

create function public.ff_classification_snapshot_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'classification_forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'corrections', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'productName', c.product_name, 'brand', c.brand, 'laboratory', c.laboratory,
        'previous', c.previous_value, 'next', c.new_value, 'evidence', c.evidence, 'reason', c.reason,
        'author', c.author_name, 'createdAt', c.created_at) order by c.created_at desc)
      from (select * from public.ff_catalog_classification_corrections order by created_at desc limit 100) c), '[]'::jsonb),
    'rules', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'correctionId', r.correction_id, 'scope', r.scope, 'scopeValue', r.scope_value,
        'condition', r.name_condition, 'value', r.new_value, 'status', r.status, 'reason', r.reason,
        'createdAt', r.created_at) order by r.created_at desc)
      from public.ff_catalog_classification_rules r), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'ruleId', a.rule_id, 'previous', a.previous_status, 'next', a.new_status,
        'reason', a.reason, 'author', a.actor_name, 'createdAt', a.created_at) order by a.created_at desc)
      from (select * from public.ff_catalog_classification_rule_audit order by created_at desc limit 100) a), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.ff_classification_actor_v1() from public, anon, authenticated;
revoke all on function public.ff_classification_record_v1(uuid, uuid, text, text, text, text, jsonb, jsonb, text, text) from public, anon;
revoke all on function public.ff_classification_rule_propose_v1(uuid, text, text, text, text) from public, anon;
revoke all on function public.ff_classification_rule_decide_v1(uuid, text, text) from public, anon;
revoke all on function public.ff_classification_snapshot_v1() from public, anon;
grant execute on function public.ff_classification_record_v1(uuid, uuid, text, text, text, text, jsonb, jsonb, text, text) to authenticated;
grant execute on function public.ff_classification_rule_propose_v1(uuid, text, text, text, text) to authenticated;
grant execute on function public.ff_classification_rule_decide_v1(uuid, text, text) to authenticated;
grant execute on function public.ff_classification_snapshot_v1() to authenticated;

-- ---------------------------------------------------------------------------
-- B. Edición de propuestas pendientes
-- ---------------------------------------------------------------------------
create function public.ff_taxonomy_edit_v1(
  p_proposal_id uuid, p_name text, p_parent_slug text default null, p_evidence text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor uuid;
  v_row public.ff_catalog_taxonomy_proposals%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_parent text := nullif(btrim(coalesce(p_parent_slug, '')), '');
  v_evidence text := nullif(btrim(coalesce(p_evidence, '')), '');
  v_slug text;
begin
  v_actor := public.ff_taxonomy_require_write();
  if length(v_name) < 3 then
    raise exception 'taxonomy_name';
  end if;
  select * into v_row from public.ff_catalog_taxonomy_proposals where id = p_proposal_id for update;
  if not found then
    raise exception 'taxonomy_proposal_missing';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'taxonomy_proposal_not_pending';
  end if;
  if v_row.proposed_name = v_name
     and v_row.parent_slug is not distinct from v_parent
     and v_row.evidence is not distinct from v_evidence then
    raise exception 'taxonomy_without_change';
  end if;
  v_slug := public.ff_taxonomy_slug(v_name);
  update public.ff_catalog_taxonomy_proposals
     set proposed_name = v_name, proposed_slug = v_slug, parent_slug = v_parent, evidence = v_evidence
   where id = p_proposal_id;
  insert into public.ff_catalog_taxonomy_audit (
    action, node_kind, node_id, before_value, after_value, actor_id, actor_name
  ) values (
    'update', v_row.node_kind, p_proposal_id,
    jsonb_build_object('name', v_row.proposed_name, 'parent', v_row.parent_slug, 'evidence', v_row.evidence),
    jsonb_build_object('name', v_name, 'parent', v_parent, 'evidence', v_evidence),
    v_actor, coalesce(nullif(current_setting('request.jwt.claim.email', true), ''), 'SuperAdmin')
  );
  return jsonb_build_object('id', p_proposal_id, 'status', 'pending', 'slug', v_slug);
end;
$$;

revoke all on function public.ff_taxonomy_edit_v1(uuid, text, text, text) from public, anon;
grant execute on function public.ff_taxonomy_edit_v1(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- C. Historial de campos de las fichas de importación
-- ---------------------------------------------------------------------------
create table public.ff_catalog_doc_row_changes (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null references public.ff_catalog_universal_imports (id) on delete cascade,
  row_id uuid not null references public.ff_catalog_doc_rows (id) on delete cascade,
  field_name text not null,
  old_value text,
  new_value text,
  source text not null,
  reason text,
  actor_id uuid not null,
  actor_name text not null,
  created_at timestamptz not null default now(),
  check (old_value is distinct from new_value)
);
create index ff_catalog_doc_row_changes_row_idx
  on public.ff_catalog_doc_row_changes (row_id, created_at desc);
alter table public.ff_catalog_doc_row_changes enable row level security;
revoke all on public.ff_catalog_doc_row_changes from public, anon, authenticated;

create function public.ff_catalog_row_change_v1(
  p_row_id uuid, p_field text, p_old text, p_new text, p_source text, p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_actor record;
  v_import uuid;
  v_id uuid;
begin
  select * into v_actor from public.ff_classification_actor_v1();
  select import_id into v_import from public.ff_catalog_doc_rows where id = p_row_id;
  if v_import is null then raise exception 'catalog_row_missing'; end if;
  if nullif(btrim(p_field), '') is null or nullif(btrim(p_source), '') is null then
    raise exception 'catalog_row_change_source_required';
  end if;
  insert into public.ff_catalog_doc_row_changes (
    import_id, row_id, field_name, old_value, new_value, source, reason, actor_id, actor_name
  ) values (
    v_import, p_row_id, btrim(p_field), nullif(p_old, ''), nullif(p_new, ''), btrim(p_source),
    nullif(btrim(p_reason), ''), v_actor.actor_id, v_actor.actor_name
  ) returning id into v_id;
  return v_id;
end;
$$;

create function public.ff_catalog_row_history_v1(p_row_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row record;
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_forbidden' using errcode = '42501';
  end if;
  select r.id, r.import_id, r.match_ref_id into v_row from public.ff_catalog_doc_rows r where r.id = p_row_id;
  if v_row.id is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'at', e.at, 'kind', e.kind, 'field', e.field, 'before', e.old_value, 'after', e.new_value,
      'source', e.source, 'reason', e.reason, 'author', e.author) order by e.at desc, e.kind, e.field)
    from (
      select c.created_at as at, 'change' as kind, c.field_name as field, c.old_value, c.new_value,
             c.source, c.reason, c.actor_name as author
        from public.ff_catalog_doc_row_changes c where c.row_id = p_row_id
      union all
      select min(f.observed_at), 'extraction', null, null, count(*)::text, f.source_file, null, null
        from public.ff_catalog_doc_fields f where f.row_id = p_row_id group by f.source_file
      union all
      select k.created_at, 'classification', null,
             concat_ws(' / ', k.previous_value ->> 'category', k.previous_value ->> 'subcategory', k.previous_value ->> 'family'),
             concat_ws(' / ', k.new_value ->> 'category', k.new_value ->> 'subcategory', k.new_value ->> 'family'),
             k.evidence, k.reason, k.author_name
        from public.ff_catalog_classification_corrections k where k.row_id = p_row_id
      union all
      select s.created_at, case when s.created_ref then 'incorporation' else 'enrichment' end, null, null, null, null, null, null
        from public.ff_catalog_doc_snapshots s
       where s.import_id = v_row.import_id and s.commercial_ref_id = v_row.match_ref_id
      union all
      select h.changed_at, 'reference', h.field_name, h.old_value, h.new_value, null, null, p.full_name
        from public.ff_catalog_ref_history h left join public.profiles p on p.id = h.changed_by
       where h.commercial_ref_id = v_row.match_ref_id
    ) e
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.ff_catalog_row_change_v1(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.ff_catalog_row_history_v1(uuid) from public, anon;
grant execute on function public.ff_catalog_row_change_v1(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.ff_catalog_row_history_v1(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- D. Clase regulatoria por presentación y bloqueo público
-- ---------------------------------------------------------------------------
-- El CN español identifica la presentación. Se guarda con 6 cifras o con 7 (dígito
-- de control). Un EAN 847000 contiene el mismo CN. El nombre no interviene.
create function public.ff_product_cn_codes_v1(p_national_code text, p_ean text)
returns text[]
language sql
immutable
set search_path = pg_catalog, public
as $$
  select coalesce(array_agg(distinct code), '{}'::text[])
  from (
    select left(regexp_replace(coalesce(p_national_code, ''), '[^0-9]', '', 'g'), 6) as code
     where regexp_replace(coalesce(p_national_code, ''), '[^0-9]', '', 'g') ~ '^[0-9]{6,7}$'
    union all
    select substring(regexp_replace(coalesce(p_ean, ''), '[^0-9]', '', 'g') from '^0?847000([0-9]{6})[0-9]$')
  ) c
  where code is not null
$$;

-- PRESCRIPTION, OTC y SNS_ACCESSORY solo proceden del Maestro oficial.
-- PARAPHARMACY solo si el Maestro lo dice. Todo lo demás es UNKNOWN.
create function public.ff_product_regulatory_status_v1(p_national_code text, p_ean text)
returns table (regulatory_class text, block_reason text, incident text)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_codes text[] := public.ff_product_cn_codes_v1(p_national_code, p_ean);
  v_classes text[];
begin
  if cardinality(v_codes) = 0 then
    return query select 'UNKNOWN'::text, null::text, 'sin_codigo_nacional'::text;
    return;
  end if;
  select coalesce(array_agg(distinct r.regulatory_class), '{}'::text[])
    into v_classes
    from public.ff_catalog_identifiers i
    join public.ff_catalog_commercial_refs r on r.id = i.commercial_ref_id
   where i.scheme = 'cn' and i.value = any (v_codes);

  if cardinality(v_codes) > 1 then
    -- El CN y el EAN identifican presentaciones distintas.
    return query select 'UNKNOWN'::text, 'datos_contradictorios'::text, 'datos_contradictorios'::text;
  elsif v_classes && array['PRESCRIPTION', 'OTC'] then
    return query select v_classes[1], 'medicamento_oficial'::text, null::text;
  elsif v_classes = array['UNKNOWN'] then
    return query select 'UNKNOWN'::text, 'clase_oficial_desconocida'::text, 'clase_oficial_desconocida'::text;
  elsif cardinality(v_classes) = 1 then
    return query select v_classes[1], null::text, null::text;
  elsif exists (select 1 from unnest(v_codes) c where c ~ '^[6-9]') then
    -- Numeración de medicamentos sin presentación oficial que la confirme.
    return query select 'UNKNOWN'::text, 'cn_de_medicamento_sin_verificar'::text, 'cn_de_medicamento_sin_verificar'::text;
  else
    return query select 'UNKNOWN'::text, null::text, 'cn_ausente_del_maestro'::text;
  end if;
end;
$$;

create function public.ff_public_product_regulatory_block_v1(p_national_code text, p_ean text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select s.block_reason is not null from public.ff_product_regulatory_status_v1(p_national_code, p_ean) s
$$;

-- Incidencias para el SuperAdmin. No corrige ni oculta nada.
create function public.ff_catalog_regulatory_incidents_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.ff_catalog_platform_read() then
    raise exception 'catalog_forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'pharmacyName', x.pharmacy_name, 'productId', x.id, 'name', x.name, 'nationalCode', x.national_code,
      'ean', x.ean, 'category', x.category, 'regulatoryClass', x.regulatory_class,
      'blockReason', x.block_reason, 'incident', x.incident, 'previouslyVisible', x.previously_visible
    ) order by x.pharmacy_name, x.block_reason nulls last, x.name)
    from (
      select ph.name as pharmacy_name, pr.id, pr.name, pr.national_code, pr.ean, pr.category,
             s.regulatory_class, s.block_reason, s.incident,
             public.ff_public_catalog_product_eligible_v1(pr.name, pr.category, pr.classification_status) as previously_visible
        from public.pharmacy_products pr
        join public.pharmacies ph on ph.id = pr.pharmacy_id
        cross join lateral public.ff_product_regulatory_status_v1(pr.national_code, pr.ean) s
       where pr.is_active and (s.block_reason is not null or s.incident = 'cn_ausente_del_maestro')
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.ff_product_cn_codes_v1(text, text) from public, anon, authenticated;
revoke all on function public.ff_product_regulatory_status_v1(text, text) from public, anon, authenticated;
revoke all on function public.ff_public_product_regulatory_block_v1(text, text) from public, anon, authenticated;
revoke all on function public.ff_catalog_regulatory_incidents_v1() from public, anon;
grant execute on function public.ff_catalog_regulatory_incidents_v1() to authenticated;

-- Añade el bloqueo a los cinco circuitos públicos sin reescribir su cuerpo.
-- Si alguna función no coincide exactamente con lo esperado, la migración se cancela.
do $$
declare
  v_item record;
  v_def text;
  v_old text;
  v_new text;
begin
  for v_item in
    select * from (values
      ('ff_public_catalog_list_v1', 'list'),
      ('ff_kiosk_search_products_v1', 'list'),
      ('ff_public_catalog_create_request_v1', 'order'),
      ('ff_public_catalog_product_for_reorder_v1', 'order'),
      ('ff_kiosk_create_order_v1', 'order')
    ) t(fn, kind)
  loop
    if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_item.fn) <> 1 then
      raise exception 'regulatory_guard_function_count: %', v_item.fn;
    end if;
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_item.fn;
    if v_item.kind = 'list' then
      v_old := 'AND public.ff_public_catalog_product_eligible_v1(';
      v_new := 'AND NOT public.ff_public_product_regulatory_block_v1(pr.national_code, pr.ean) ' || v_old;
    else
      v_old := 'IF NOT public.ff_public_catalog_product_eligible_v1(';
      v_new := 'IF public.ff_public_product_regulatory_block_v1(v_product.national_code, v_product.ean) OR NOT public.ff_public_catalog_product_eligible_v1(';
    end if;
    if position('ff_public_product_regulatory_block_v1' in v_def) > 0
       or (length(v_def) - length(replace(v_def, v_old, ''))) <> length(v_old) then
      raise exception 'regulatory_guard_unexpected_body: %', v_item.fn;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end $$;
