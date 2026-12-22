#!/usr/bin/env node
/**
 * Carga autorizada CIMA + nomenclátor desde la base aislada hacia STAGING.
 * No copia Hefame, sintéticos, cuentas locales, precios ni stock.
 * Fotografías solo commercial_cleared. Conserva FF-GEN ya presentes.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PROD = 'gsnohwsvjxpjfcsstnfd';
const STAGING = 'dazfdcjscnpfvhcyjddt';
const CONTAINER = 'ff-cima-catalog-a1';
const SOURCE = 'farmafacil_cima_a1';

const LOAD_PLAN = [
  // STAGING ya tiene los 100 FF-GEN con taxonomía. No se copian desde la base aislada,
  // donde esa tabla solo guarda id y nombre.
  { table: 'ff_catalog_sources', conflict: '(code)', replaceUnusedCodes: true },
  { table: 'ff_catalog_medicines', conflict: '(id)' },
  { table: 'ff_catalog_commercial_refs', conflict: '(id)' },
  { table: 'ff_catalog_identifiers', conflict: '(id)', sourceCodes: ['cima', 'nomenclator_sns'] },
  { table: 'ff_catalog_source_facts', conflict: '(id)', sourceCodes: ['cima', 'nomenclator_sns'] },
  { table: 'ff_catalog_source_payloads', conflict: '(id)', sourceCodes: ['cima', 'nomenclator_sns'] },
  { table: 'ff_catalog_alerts', conflict: '(id)', sourceCodes: ['cima', 'nomenclator_sns'] },
  { table: 'ff_catalog_supply_issues', conflict: '(id)', sourceCodes: ['cima', 'nomenclator_sns'] },
  { table: 'ff_catalog_conflicts', conflict: '(id)' },
  {
    table: 'ff_catalog_regulatory_alerts',
    conflict: '(id)',
    sourceCodes: ['cima', 'nomenclator_sns'],
    nullColumns: ['run_id'],
  },
  { table: 'ff_catalog_media', conflict: '(id)', where: "license_status = 'commercial_cleared'" },
];

function fail(msg) {
  console.error(`[catalog-load] ABORT: ${msg}`);
  process.exit(1);
}

function parseEnv(path) {
  const out = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}

function preferSessionPooler(databaseUrl) {
  try {
    const u = new URL(databaseUrl.replace(/^postgres:/i, 'postgresql:'));
    if (u.port === '6543' && /pooler\.supabase\.com$/i.test(u.hostname)) {
      u.port = '5432';
      u.searchParams.delete('pgbouncer');
      return u.toString();
    }
  } catch {
    /* keep */
  }
  return databaseUrl;
}

const envPath = resolve('.env.staging.local');
if (!existsSync(envPath)) fail('Falta .env.staging.local');
const env = parseEnv(envPath);
const db = preferSessionPooler(env.DATABASE_URL || '');
if (!db || db.includes(PROD) || !db.includes(STAGING)) fail('DATABASE_URL no es STAGING');

function dockerSql(sql) {
  const r = spawnSync(
    'docker',
    ['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', SOURCE, '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
    { encoding: 'utf8', input: sql, maxBuffer: 16 * 1024 * 1024 }
  );
  if (r.status !== 0) fail(r.stderr || r.stdout || 'docker psql');
  return r.stdout.trim();
}

function stagingSql(sql) {
  const r = spawnSync('psql', [db, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', sql], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.status !== 0) fail(r.stderr || r.stdout || 'staging psql');
  return r.stdout.trim();
}

function columns(which, table) {
  const sql = `select column_name from information_schema.columns
    where table_schema='public' and table_name='${table}'
    order by ordinal_position;`;
  const text = which === 'source' ? dockerSql(sql) : stagingSql(sql);
  return text.split('\n').map((l) => l.trim()).filter(Boolean);
}

function copySelect(cols, table, options = {}) {
  const nullColumns = new Set(options.nullColumns ?? []);
  const projected = cols
    .map((column) => (nullColumns.has(column) ? `null::uuid as ${column}` : column))
    .join(', ');
  const filters = [];
  if (options.sourceCodes?.length) {
    const codes = options.sourceCodes.map((code) => `'${code}'`).join(', ');
    filters.push(`source_id in (select id from public.ff_catalog_sources where code in (${codes}))`);
  }
  if (options.where) filters.push(options.where);
  const where = filters.length ? ` where ${filters.join(' and ')}` : '';
  return `select ${projected} from public.${table}${where}`;
}

function loadTable(item) {
  const sourceColumns = columns('source', item.table);
  const targetColumns = columns('target', item.table);
  const usable = sourceColumns.filter((c) => targetColumns.includes(c));
  if (!usable.length) fail(`sin columnas comunes ${item.table}`);
  const selectSql = copySelect(usable, item.table, item);
  const dumpFile = join(tmpdir(), `ff-staging-${item.table}.csv`);
  console.log(`[catalog-load] ${item.table}`);
  const dump = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      SOURCE,
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `copy (${selectSql}) to stdout with (format csv)`,
    ],
    { encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 }
  );
  if (dump.status !== 0) fail(dump.stderr || `dump ${item.table}`);
  writeFileSync(dumpFile, dump.stdout);
  const colList = usable.join(', ');
  const replace = item.replaceUnusedCodes
    ? `delete from public.${item.table} target
       where not exists (select 1 from public.ff_catalog_identifiers child where child.source_id = target.id)
         and not exists (select 1 from public.ff_catalog_source_payloads child where child.source_id = target.id)
         and not exists (select 1 from public.ff_catalog_source_facts child where child.source_id = target.id)
         and exists (
           select 1 from stage incoming
           where incoming.code = target.code and incoming.id is distinct from target.id
         );`
    : '';
  const scriptFile = join(tmpdir(), `ff-staging-${item.table}.sql`);
  writeFileSync(
    scriptFile,
    `create temp table stage (like public.${item.table} including defaults);
alter table stage drop column if exists description;
alter table stage drop column if exists synonyms;
alter table stage drop column if exists search_tags;
alter table stage drop column if exists origin_supplier;
alter table stage drop column if exists text_reuse_rights;
alter table stage drop column if exists image_reuse_rights;
\\copy stage (${colList}) from '${dumpFile}' with (format csv)
${replace}
insert into public.${item.table} (${colList})
select ${colList} from stage
on conflict ${item.conflict} do nothing;
drop table stage;
`
  );
  const load = spawnSync('psql', [db, '-v', 'ON_ERROR_STOP=1', '-f', scriptFile], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  try {
    unlinkSync(scriptFile);
  } catch {
    /* ignore */
  }
  try {
    unlinkSync(dumpFile);
  } catch {
    /* ignore */
  }
  if (load.status !== 0) fail(load.stderr || load.stdout || `load ${item.table}`);
}

const skipHeavy = process.argv.includes('--without-payloads');
for (const item of LOAD_PLAN) {
  if (skipHeavy && (item.table === 'ff_catalog_source_facts' || item.table === 'ff_catalog_source_payloads')) {
    console.log(`[catalog-load] omitido ${item.table}`);
    continue;
  }
  loadTable(item);
}

console.log(
  stagingSql(`
select
  (select count(*) from public.ff_catalog_commercial_refs) as refs,
  (select count(*) from public.ff_catalog_medicines) as medicines,
  (select count(*) from public.ff_catalog_commercial_refs where regulatory_class in ('PRESCRIPTION','OTC')) as presentations,
  (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'SNS_ACCESSORY') as accessories,
  (select count(*) from public.ff_master_catalog_products) as ffgen,
  (select count(*) from public.ff_catalog_commercial_refs where publication_status = 'published') as published,
  (select count(*) from public.ff_catalog_universal_imports) as imports,
  pg_size_pretty(pg_database_size(current_database())) as db_size;
`)
);
