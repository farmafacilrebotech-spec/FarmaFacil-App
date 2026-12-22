#!/usr/bin/env node
/**
 * Aplica solo las migraciones nuevas de consolidación. Rechaza producción.
 * No reaplica 160–179.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const PROD = 'gsnohwsvjxpjfcsstnfd';
const STAGING = 'dazfdcjscnpfvhcyjddt';
const FILES = [
  '180_catalog_master_enrichment_v1.sql',
  '181_catalog_pharmacy_link_v1.sql',
];

function fail(msg) {
  console.error(`[catalog-consolidation] ABORT: ${msg}`);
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
`;

function psql(args, input) {
  const r = spawnSync('psql', [db, '-v', 'ON_ERROR_STOP=1', ...args], {
    encoding: 'utf8',
    input,
    stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit',
  });
  if (r.status !== 0) fail(`psql exit ${r.status}`);
}

psql(['-c', preamble]);
for (const file of FILES) {
  const full = resolve('supabase/migrations', file);
  console.log(`[catalog-consolidation] → ${file}`);
  psql(['-f', '-'], `${preamble}\n${readFileSync(full, 'utf8')}`);
}
console.log('[catalog-consolidation] esquema aplicado');
