export const PREPARED_ORDER = [
  '107_catalog_commercial_identity_v1.sql',
  '108_catalog_cima_import_v1.sql',
  '109_catalog_cima_error_resolution_v1.sql',
  '110_catalog_sync_v1.sql',
  '111_catalog_master_admin_v1.sql',
  '112_catalog_sync_history_v1.sql',
  '113_catalog_master_sort_v1.sql',
  '114_catalog_nomenclator_accessories_v1.sql',
  '115_catalog_universal_import_v1.sql',
  '116_catalog_master_indicators_identity_v1.sql',
  '117_catalog_import_sessions_v1.sql',
  '118_catalog_intelligence_v1.sql',
  '119_catalog_attribute_protection.sql',
  '119_catalog_controlled_automation_v1.sql',
] as const;

const PREPARED_GUARD = `do $$
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)' then
    raise exception 'catalog_prepared_refuses_shared_database'
      using errcode = '42501';
  end if;
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'preparado' then
    raise exception 'catalog_prepared_requires_explicit_authorization'
      using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_prepared_database_mismatch'
      using errcode = '42501';
  end if;
  if current_database() = 'farmafacil_cima_a1'
     or current_setting('ff.catalog_target_database', true) = 'farmafacil_cima_a1' then
    raise exception 'catalog_prepared_refuses_historical_database'
      using errcode = '42501';
  end if;
end $$;`;

const NOMENCLATOR_RUNTIME_GUARD = `  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)'
     or current_database() = 'farmafacil_cima_a1' then
    raise exception 'nomenclator_refuses_unexpected_database' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.ff_catalog_environment
    where id and kind = 'prepared-local'
  ) then
    raise exception 'catalog_environment_not_authorized' using errcode = '42501';
  end if;`;

const SYNTHETIC_MARKERS = [
  'NUBEL',
  'ORALIN',
  'BEBELIN',
  'NUTRIA',
  'VITANEX',
  'SANIX',
  'CAPILIA',
  'DUSOL',
];

export function replaceIsolatedGuard(sql: string): string {
  const start = sql.indexOf('do $$');
  const end = sql.indexOf('end $$;', start);
  if (start < 0 || end < 0) throw new Error('catalog_prepared_guard_missing');
  const block = sql.slice(start, end);
  if (!block.includes('current_database')) throw new Error('catalog_prepared_guard_unexpected');
  return `${sql.slice(0, start)}${PREPARED_GUARD}${sql.slice(end + 'end $$;'.length)}`;
}

export function withoutIsolatedStaff(sql: string): { sql: string; staffSql: string | null } {
  const start = sql.indexOf('create table if not exists public.ff_isolated_staff_accounts');
  const end = sql.indexOf('grant select on table public.ff_master_catalog_products to authenticated;');
  if (start < 0) return { sql, staffSql: null };
  if (end < start) throw new Error('catalog_prepared_staff_block_open');
  const staffSql = sql.slice(start, end).trim();
  const note = `-- Cuentas locales extraídas a fixtures/isolated-staff.sql.\n-- Una instalación limpia no las crea.\n\n`;
  return { sql: `${sql.slice(0, start)}${note}${sql.slice(end)}`, staffSql };
}

export function withoutSyntheticSeed(sql: string): string {
  const start = sql.indexOf('insert into public.ff_catalog_intelligence_dictionary');
  if (start < 0) return sql;
  const end = sql.indexOf('alter table public.ff_catalog_intelligence_jobs enable row level security;', start);
  if (end < start) throw new Error('catalog_prepared_synthetic_block_open');
  const block = sql.slice(start, end);
  if (!SYNTHETIC_MARKERS.every((brand) => block.includes(brand))) {
    throw new Error('catalog_prepared_synthetic_seed_unexpected');
  }
  const note = `-- Marcas sintéticas extraídas a fixtures/synthetic-dictionary.sql.\n-- Una instalación limpia no las inserta.\n\n`;
  return `${sql.slice(0, start)}${note}${sql.slice(end)}`;
}

export function prepareMigration(filename: string, sql: string): string {
  let next = replaceIsolatedGuard(sql);
  next = withoutSyntheticSeed(next);
  next = withoutIsolatedStaff(next).sql;
  next = next.replace(
    `  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'nomenclator_refuses_unexpected_database' using errcode = '42501';
  end if;`,
    NOMENCLATOR_RUNTIME_GUARD
  );
  const header = `-- Preparada desde supabase/migrations/${filename}
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

`;
  return `${header}${next}`;
}

export function isolatedStaffFixture(staffSql: string): string {
  return `-- Fixture exclusivo de la base histórica. No forma parte de la instalación limpia.
do $$
begin
  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'isolated_staff_fixture_refuses_other_database' using errcode = '42501';
  end if;
  if current_setting('ff.catalog_fixture', true) is distinct from 'cuentas-locales' then
    raise exception 'isolated_staff_fixture_requires_explicit_fixture' using errcode = '42501';
  end if;
end $$;

${staffSql}
`;
}

export function syntheticDictionaryFixture(): string {
  return `-- Fixture exclusivo de la base histórica. No forma parte de la instalación limpia.
do $$
begin
  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'synthetic_dictionary_fixture_refuses_other_database' using errcode = '42501';
  end if;
  if current_setting('ff.catalog_fixture', true) is distinct from 'diccionario-sintetico' then
    raise exception 'synthetic_dictionary_fixture_requires_explicit_fixture' using errcode = '42501';
  end if;
end $$;

insert into public.ff_catalog_intelligence_dictionary
  (kind, scope, term, value, status, evidence)
select 'brand', 'global', term, term, 'approved', 'Marca del conjunto sintético B.1.4.1. No procede de un catálogo real.'
from (values ('NUBEL'), ('ORALIN'), ('BEBELIN'), ('NUTRIA'), ('VITANEX'), ('SANIX'), ('CAPILIA'), ('DUSOL')) as seed(term)
where not exists (
  select 1 from public.ff_catalog_intelligence_dictionary existing
  where existing.kind = 'brand' and lower(existing.term) = lower(seed.term)
);
`;
}
