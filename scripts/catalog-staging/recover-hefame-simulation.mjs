#!/usr/bin/env node
/**
 * Recupera en STAGING la importación aislada de Hefame como simulación.
 * No confirma. No crea referencias del Maestro. No toca catálogos de farmacia.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const PROD = 'gsnohwsvjxpjfcsstnfd';
const STAGING = 'dazfdcjscnpfvhcyjddt';
const IMPORT_ID = '3e570586-155c-41f5-977c-8fea7126cb02';
const ACTOR = '27d68289-8ba0-42c8-a1ab-60925b8ab544';
const CSV_PATH = '/tmp/ff-hefame-sim/review-rows.csv';

function fail(msg) {
  console.error(`[hefame-sim] ABORT: ${msg}`);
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

const envPath = resolve('.env.staging.local');
if (!existsSync(envPath)) fail('Falta .env.staging.local');
const env = parseEnv(envPath);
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
const db = preferSessionPooler(env.DATABASE_URL || '');
if (!db || db.includes(PROD) || !db.includes(STAGING)) fail('DATABASE_URL no es STAGING');

function run(cmd, args, input) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) fail(`${cmd} exit ${r.status}: ${r.stderr || r.stdout}`);
  return r.stdout;
}

const header = run('docker', [
  'exec', '-i', 'ff-cima-catalog-a1',
  'psql', '-U', 'postgres', '-d', 'farmafacil_cima_a1', '-At', '-F', '\t', '-c',
  `select source_name, provider_type, coalesce(catalog_on::text, ''), coalesce(origin, ''), reuse_rights,
          coalesce(restrictions, ''), file_name, coalesce(sheet_name, ''), headers::text, mapping::text,
          summary::text, catalog_precision
   from public.ff_catalog_universal_imports where id='${IMPORT_ID}'`,
]).trim();
if (!header) fail('No está la importación aislada de Hefame');

const csv = run('docker', [
  'exec', '-i', 'ff-cima-catalog-a1',
  'psql', '-U', 'postgres', '-d', 'farmafacil_cima_a1', '-c',
  `\\copy (
     select row_index, decision, group_key, approval, issues::text, cn, ean, supplier_ref,
            display_name, brand, manufacturer, laboratory_name, format_label, family_label, subfamily_label,
            description, declared_class, price_text, stock_text, photo_url, source_code
     from public.ff_catalog_import_review_rows
     where import_id='${IMPORT_ID}'
     order by row_index
   ) to stdout with csv`,
]);
writeFileSync(CSV_PATH, csv);

const simulation = {
  rows: 8050,
  newRefs: 7844,
  exactMatches: 26,
  doubtfulMatches: 180,
  duplicates: 4,
  medicinesExcluded: 0,
  existingAccessories: 206,
  parapharmacyCandidates: 7844,
  brandsIdentified: 0,
  laboratoriesIdentified: 9,
  insufficientInfo: 8050,
  reuseRights: 'unreviewed',
  incorporated: false,
};

const parts = header.split('\t');
const [sourceName, providerType, catalogOn, origin, , restrictions, fileName, sheetName, headers, mapping, summary, precision] = parts;

const sql = `
begin;
delete from public.ff_catalog_import_review_rows where import_id = '${IMPORT_ID}';
delete from public.ff_catalog_universal_imports where id = '${IMPORT_ID}';
insert into public.ff_catalog_universal_imports (
  id, status, source_name, provider_type, catalog_on, origin, reuse_rights, restrictions,
  file_name, sheet_name, headers, mapping, summary, result, actor_name, created_by, catalog_precision
) values (
  '${IMPORT_ID}',
  'analyzed',
  $src$${sourceName}$src$,
  $prv$${providerType}$prv$,
  ${catalogOn ? `'${catalogOn}'` : 'null'},
  $org$${origin}$org$,
  'unreviewed',
  $rst$${restrictions || 'Derechos de reutilización pendientes. Simulación sin incorporación.'}$rst$,
  $fn$${fileName}$fn$,
  ${sheetName ? `$sh$${sheetName}$sh$` : 'null'},
  $hdr$${headers}$hdr$::jsonb,
  $map$${mapping}$map$::jsonb,
  $sum$${summary}$sum$::jsonb,
  $res$${JSON.stringify(simulation)}$res$::jsonb,
  'SuperAdmin STAGING',
  '${ACTOR}',
  '${precision || 'day'}'
);
create temporary table tmp_hefame_rows (
  row_index integer, decision text, group_key text, approval text, issues text,
  cn text, ean text, supplier_ref text, display_name text, brand text, manufacturer text, laboratory_name text,
  format_label text, family_label text, subfamily_label text, description text, declared_class text,
  price_text text, stock_text text, photo_url text, source_code text
);
\\copy tmp_hefame_rows from '${CSV_PATH}' with csv
insert into public.ff_catalog_import_review_rows (
  import_id, row_index, decision, group_key, approval, issues, cn, ean, supplier_ref,
  display_name, brand, manufacturer, laboratory_name, format_label, family_label, subfamily_label,
  description, declared_class, price_text, stock_text, photo_url, source_code
)
select
  '${IMPORT_ID}', row_index, decision, group_key, approval, coalesce(issues, '[]')::jsonb, cn, ean, supplier_ref,
  display_name, brand, manufacturer, laboratory_name, format_label, family_label, subfamily_label,
  description, declared_class, price_text, stock_text, photo_url, source_code
from tmp_hefame_rows;
commit;
select status, reuse_rights from public.ff_catalog_universal_imports where id='${IMPORT_ID}';
select count(*) as recovered_rows from public.ff_catalog_import_review_rows where import_id='${IMPORT_ID}';
select count(*) as maestro_refs from public.ff_catalog_commercial_refs;
select count(*) as pharmacy_products from public.pharmacy_products;
`;

const loaded = spawnSync('psql', [db, '-v', 'ON_ERROR_STOP=1'], {
  encoding: 'utf8',
  input: sql,
  maxBuffer: 64 * 1024 * 1024,
});
if (loaded.status !== 0) fail(loaded.stderr || loaded.stdout);
console.log(loaded.stdout);
console.log('[hefame-sim] importación recuperada en estado analyzed. Sin incorporación.');
