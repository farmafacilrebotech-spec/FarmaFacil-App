#!/usr/bin/env node
/**
 * Aplica el esquema del Maestro en STAGING. Rechaza producción.
 * No carga datos. No toca migraciones ya aplicadas.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const PROD = 'gsnohwsvjxpjfcsstnfd';
const STAGING = 'dazfdcjscnpfvhcyjddt';
const FILES = [
  '162_catalog_commercial_identity_v1.sql',
  '163_catalog_cima_import_v1.sql',
  '164_catalog_cima_error_resolution_v1.sql',
  '165_catalog_sync_v1.sql',
  '166_catalog_master_admin_v1.sql',
  '167_catalog_sync_history_v1.sql',
  '168_catalog_master_sort_v1.sql',
  '169_catalog_nomenclator_accessories_v1.sql',
  '170_catalog_universal_import_v1.sql',
  '171_catalog_master_indicators_identity_v1.sql',
  '172_catalog_import_sessions_v1.sql',
  '173_catalog_intelligence_v1.sql',
  '174_catalog_attribute_protection.sql',
  '175_catalog_controlled_automation_v1.sql',
  '176_catalog_master_operational_fields_v1.sql',
];

function fail(msg) {
  console.error(`[catalog-staging] ABORT: ${msg}`);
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
if (env.FF_SUPABASE_TARGET !== 'staging') fail('FF_SUPABASE_TARGET debe ser staging');
const db = preferSessionPooler(env.DATABASE_URL || '');
if (!db || db.includes(PROD) || !db.includes(STAGING)) fail('DATABASE_URL no es STAGING');

const preamble = `
select set_config('ff.catalog_migration_authorization', 'staging-autorizado', false);
select set_config('ff.catalog_target_database', current_database(), false);
create table if not exists public.ff_catalog_environment (
  id boolean primary key default true,
  kind text not null,
  constraint ff_catalog_environment_one_chk check (id),
  constraint ff_catalog_environment_kind_chk check (kind = 'staging')
);
insert into public.ff_catalog_environment (id, kind)
values (true, 'staging')
on conflict (id) do update set kind = excluded.kind;
`;

function psql(args, input) {
  const r = spawnSync('psql', [db, '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8',
    input,
    stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit',
  });
  if (r.status !== 0) fail(`psql exit ${r.status}`);
}

console.log('[catalog-staging] preamble');
psql(['-c', preamble]);

for (const file of FILES) {
  const full = resolve('supabase/migrations', file);
  console.log(`[catalog-staging] → ${file}`);
  const sql = `${preamble}\n${readFileSync(full, 'utf8')}`;
  psql(['-f', '-'], sql);
}

console.log('[catalog-staging] esquema aplicado');
