export const PREP_DATABASE_PATTERN = /^farmafacil_cima_prep_[0-9]{8}$/;

export const LOAD_PLAN = [
  { table: 'ff_master_catalog_products', conflict: '(id)' },
  { table: 'ff_catalog_sources', conflict: '(code)', replaceUnusedCodes: true },
  { table: 'ff_catalog_medicines', conflict: '(id)' },
  { table: 'ff_catalog_commercial_refs', conflict: '(id)' },
  {
    table: 'ff_catalog_identifiers',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
  },
  {
    table: 'ff_catalog_source_facts',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
  },
  {
    table: 'ff_catalog_source_payloads',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
  },
  {
    table: 'ff_catalog_alerts',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
  },
  {
    table: 'ff_catalog_supply_issues',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
  },
  { table: 'ff_catalog_conflicts', conflict: '(id)' },
  {
    table: 'ff_catalog_regulatory_alerts',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
    nullColumns: ['run_id'],
  },
  {
    table: 'ff_catalog_media',
    conflict: '(id)',
    where: "license_status = 'commercial_cleared'",
  },
] as const;

export const EXCLUDED_TABLES = [
  'ff_catalog_universal_imports',
  'ff_catalog_import_review_rows',
  'ff_catalog_intelligence_jobs',
  'ff_catalog_intelligence_proposals',
  'ff_catalog_intelligence_dictionary',
  'ff_catalog_intelligence_cache',
  'ff_isolated_staff_accounts',
  'ff_catalog_sync_runs',
  'ff_catalog_sync_events',
] as const;

export function authorizationPreamble(databaseName: string): string {
  if (!PREP_DATABASE_PATTERN.test(databaseName)) {
    throw new Error('catalog_prepared_database_name');
  }
  return `select set_config('ff.catalog_migration_authorization', 'preparado', false);
select set_config('ff.catalog_target_database', '${databaseName}', false);

create table if not exists public.ff_catalog_environment (
  id boolean primary key default true,
  kind text not null,
  constraint ff_catalog_environment_one_chk check (id),
  constraint ff_catalog_environment_kind_chk check (kind = 'prepared-local')
);

insert into public.ff_catalog_environment (id, kind)
values (true, 'prepared-local')
on conflict (id) do nothing;
`;
}

export function copySelect(columns: string[], table: string, options: {
  sourceCodes?: readonly string[];
  where?: string;
  nullColumns?: readonly string[];
} = {}): string {
  const nullColumns = new Set(options.nullColumns ?? []);
  const projected = columns
    .map((column) => (nullColumns.has(column) ? `null::uuid as ${column}` : column))
    .join(', ');
  const filters = [];
  if (options.sourceCodes?.length) {
    const codes = options.sourceCodes.map((code) => `'${code}'`).join(', ');
    filters.push(
      `source_id in (select id from public.ff_catalog_sources where code in (${codes}))`
    );
  }
  if (options.where) filters.push(options.where);
  const where = filters.length ? ` where ${filters.join(' and ')}` : '';
  return `select ${projected} from public.${table}${where}`;
}
