-- 172_catalog_import_sessions_v1.sql
-- Integración STAGING del Maestro. Número nuevo: no reutiliza 107–119.
-- Las migraciones originales siguen aplicadas solo en farmafacil_cima_a1.
-- No aplicar en producción. Exige ff.catalog_migration_authorization = staging-autorizado.
-- No incorpora Hefame, marcas sintéticas, cuentas locales, precios ni stock.

-- =============================================================================
-- 117_catalog_import_sessions_v1.sql
-- Estados de la sesión, precisión de fecha y protección del CN no verificado.
-- Solo la base aislada. No autoriza derechos ni publica referencias.
-- =============================================================================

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

alter table public.ff_catalog_universal_imports
  drop constraint if exists ff_catalog_universal_import_status_chk;

alter table public.ff_catalog_universal_imports
  add constraint ff_catalog_universal_import_status_chk check (
    status = any (array[
      'draft', 'pending_validation', 'validated', 'analyzed',
      'confirmed', 'cancelled', 'error'
    ])
  );

alter table public.ff_catalog_universal_imports
  add column if not exists catalog_precision text not null default 'day';

alter table public.ff_catalog_universal_imports
  drop constraint if exists ff_catalog_universal_import_precision_chk;

alter table public.ff_catalog_universal_imports
  add constraint ff_catalog_universal_import_precision_chk check (
    catalog_precision = any (array['day', 'month', 'year'])
  );

alter table public.ff_catalog_universal_imports
  add column if not exists activity jsonb not null default '[]'::jsonb;

alter table public.ff_catalog_import_review_rows
  add column if not exists source_code text;

update public.ff_catalog_import_review_rows
set source_code = cn
where source_code is null
  and cn is not null;

do $$
declare
  def text;
  next text;
begin
  def := pg_get_functiondef('public.ff_catalog_cancel_universal_import(uuid)'::regprocedure);
  next := replace(
    def,
    'and status = ''validated'';',
    'and status = any (array[''draft'', ''pending_validation'', ''validated'', ''analyzed'', ''error'']);'
  );
  if next = def then
    raise exception 'cancel_status_guard_not_found';
  end if;
  execute next;

  def := pg_get_functiondef('public.ff_catalog_confirm_universal_import(uuid, text[], integer[], integer[])'::regprocedure);
  next := replace(
    def,
    $old$v_allowed := v_import.reuse_rights = any (array['commercial_cleared', 'tenant_owned']);$old$,
    $new$v_allowed := v_import.reuse_rights = any (array['commercial_cleared', 'tenant_owned']);
  if not v_allowed then
    raise exception 'catalog_import_rights_not_cleared' using errcode = '42501';
  end if;$new$
  );
  if next = def then
    raise exception 'confirm_rights_guard_not_found';
  end if;
  def := next;
  next := replace(
    def,
    $old$if v_row.cn is not null then
        insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
        values (v_ref, 'cn', v_row.cn, v_source);
      end if;$old$,
    $new$-- Una alta nueva conserva el código como candidato. No se registra como CN verificado.
      if v_row.decision = 'existing_cima' and v_row.cn is not null then
        insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
        values (v_ref, 'cn', v_row.cn, v_source);
      end if;$new$
  );
  if next = def then
    raise exception 'confirm_cn_guard_not_found';
  end if;
  execute next;
end $$;
