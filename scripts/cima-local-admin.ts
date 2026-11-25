import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import pg from 'pg';

import { hashStaffPassword } from '../lib/catalog/staff-password.ts';

const { Pool } = pg;
const SUPER_EMAIL = 'superadmin.cima.a4@farmafacil.local';
const DENIED_EMAIL = 'farmacia.cima.a4@farmafacil.local';

function passwordFromContainer(): string {
  return execFileSync(
    'docker',
    ['exec', 'ff-cima-catalog-a1', 'printenv', 'POSTGRES_PASSWORD'],
    { encoding: 'utf8' }
  ).trim();
}

const adminPassword = passwordFromContainer();
const admin = new Pool({
  host: '127.0.0.1',
  port: 54540,
  user: 'postgres',
  password: adminPassword,
  database: 'farmafacil_cima_a1',
});

function randomSecret(): string {
  return randomBytes(24).toString('base64url');
}

async function ensureAccount(
  email: string,
  fullName: string,
  superadmin: boolean
): Promise<string | null> {
  const existing = await admin.query(
    'select email from public.ff_isolated_staff_accounts where lower(email) = lower($1)',
    [email]
  );
  if (existing.rowCount) return null;
  const profileId = randomUUID();
  const password = randomSecret();
  await admin.query('insert into public.profiles (id) values ($1)', [profileId]);
  if (superadmin) {
    await admin.query(
      `insert into public.platform_user_roles (profile_id, platform_role_id)
       select $1, id from public.platform_roles where key = 'PLATFORM_SUPERADMIN'`,
      [profileId]
    );
  }
  await admin.query(
    `insert into public.ff_isolated_staff_accounts
       (profile_id, email, password_hash, full_name)
     values ($1, $2, $3, $4)`,
    [profileId, email, hashStaffPassword(password), fullName]
  );
  return password;
}

async function main(): Promise<void> {
  const identity = await admin.query('select current_database() as name');
  if (identity.rows[0].name !== 'farmafacil_cima_a1') {
    throw new Error('isolated_database_mismatch');
  }

  let appPassword = '';
  const envPath = '.env.local';
  if (existsSync(envPath)) {
    const current = readFileSync(envPath, 'utf8');
    const match = current.match(/ff_catalog_app:([^@]+)@/);
    appPassword = match ? decodeURIComponent(match[1]) : '';
  }
  if (!appPassword) {
    appPassword = randomSecret();
    const quoted = await admin.query('select quote_literal($1) as password', [appPassword]);
    await admin.query(
      `alter role ff_catalog_app password ${quoted.rows[0].password}`
    );
    const secret = randomSecret() + randomSecret();
    writeFileSync(
      envPath,
      [
        'FF_ISOLATED_CATALOG=1',
        `FF_ISOLATED_DATABASE_URL=postgres://ff_catalog_app:${encodeURIComponent(appPassword)}@127.0.0.1:54540/farmafacil_cima_a1`,
        `FF_ISOLATED_SESSION_SECRET=${secret}`,
        'FF_APP_ENV=isolated',
        '',
      ].join('\n')
    );
  }

  const notes: string[] = [];
  const superPassword = await ensureAccount(SUPER_EMAIL, 'SuperAdmin de pruebas', true);
  const deniedPassword = await ensureAccount(DENIED_EMAIL, 'Farmacia de pruebas', false);
  if (superPassword) notes.push(`SuperAdmin ${SUPER_EMAIL} ${superPassword}`);
  if (deniedPassword) notes.push(`Sin acceso ${DENIED_EMAIL} ${deniedPassword}`);
  if (notes.length) {
    writeFileSync('.env.cima-a4.local', `${notes.join('\n')}\n`, { flag: 'a' });
  }

  const app = new Pool({
    host: '127.0.0.1',
    port: 54540,
    user: 'ff_catalog_app',
    password: appPassword,
    database: 'farmafacil_cima_a1',
  });
  const superRow = await admin.query(
    'select profile_id from public.ff_isolated_staff_accounts where lower(email) = lower($1)',
    [SUPER_EMAIL]
  );
  const deniedRow = await admin.query(
    'select profile_id from public.ff_isolated_staff_accounts where lower(email) = lower($1)',
    [DENIED_EMAIL]
  );
  const client = await app.connect();
  try {
    await client.query('begin');
    await client.query('set local role authenticated');
    const hidden = await client.query('select count(*)::int as total from public.ff_catalog_commercial_refs');
    if (hidden.rows[0].total !== 0) throw new Error(`rls_without_identity:${hidden.rows[0].total}`);
    await client.query('rollback');

    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
      deniedRow.rows[0].profile_id,
    ]);
    const denied = await client.query('select count(*)::int as total from public.ff_catalog_commercial_refs');
    if (denied.rows[0].total !== 0) throw new Error(`rls_denied:${denied.rows[0].total}`);
    await client.query('rollback');

    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
      superRow.rows[0].profile_id,
    ]);
    const visible = await client.query('select count(*)::int as total from public.ff_catalog_commercial_refs');
    const storage = await client.query('select public.ff_catalog_storage_bytes() as result');
    await client.query('rollback');
    const bytes = storage.rows[0].result;
    const parts = Number(bytes.heapBytes) + Number(bytes.auxiliaryBytes) + Number(bytes.indexBytes);
    if (parts !== Number(bytes.catalogBytes)) throw new Error('storage_parts_mismatch');
    if (Number(bytes.catalogBytes) > Number(bytes.databaseBytes)) {
      throw new Error('storage_catalog_larger_than_database');
    }
    console.log(`RLS_PASS visible=${visible.rows[0].total} denied=0 anonymous=0`);
    console.log(
      `STORAGE_BYTES database=${bytes.databaseBytes} catalog=${bytes.catalogBytes} heap=${bytes.heapBytes} auxiliary=${bytes.auxiliaryBytes} indexes=${bytes.indexBytes}`
    );
  } finally {
    client.release();
    await app.end();
    await admin.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
