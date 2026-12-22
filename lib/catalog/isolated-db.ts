import { Pool, type PoolClient } from 'pg';

import { isolatedCatalogConfigured } from './isolated-env.ts';
import {
  catalogRuntimeContainsProduction,
  stagingMasterCatalogConfigured,
} from './catalog-runtime.ts';

let pool: Pool | null = null;
let identityChecked = false;

function connectionString(): string {
  if (isolatedCatalogConfigured()) {
    return process.env.FF_ISOLATED_DATABASE_URL ?? '';
  }
  if (stagingMasterCatalogConfigured()) {
    return process.env.DATABASE_URL ?? '';
  }
  throw new Error('catalog_database_not_configured');
}

function getPool(): Pool {
  if (!isolatedCatalogConfigured() && !stagingMasterCatalogConfigured()) {
    throw new Error('isolated_catalog_not_configured');
  }
  if (catalogRuntimeContainsProduction()) {
    throw new Error('catalog_refuses_production');
  }
  if (!pool) {
    pool = new Pool({
      connectionString: connectionString(),
      max: 4,
      idleTimeoutMillis: 10_000,
      statement_timeout: 20_000,
      ssl: stagingMasterCatalogConfigured()
        ? { rejectUnauthorized: false }
        : undefined,
    });
  }
  return pool;
}

async function assertDatabase(client: PoolClient): Promise<void> {
  if (identityChecked) return;
  const identity = await client.query<{ name: string }>(
    'select current_database() as name'
  );
  const name = identity.rows[0]?.name;
  if (isolatedCatalogConfigured()) {
    if (name !== 'farmafacil_cima_a1') {
      throw new Error('isolated_database_mismatch');
    }
  } else if (stagingMasterCatalogConfigured()) {
    if (name !== 'postgres') {
      throw new Error('staging_database_mismatch');
    }
    const envRow = await client.query<{ kind: string }>(
      `select kind from public.ff_catalog_environment where id`
    );
    if (envRow.rows[0]?.kind !== 'staging') {
      throw new Error('staging_catalog_environment_missing');
    }
  } else {
    throw new Error('catalog_database_not_configured');
  }
  identityChecked = true;
}

export async function withAppRole<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await assertDatabase(client);
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function withSuperAdmin<T>(
  profileId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  return withAppRole(async (client) => {
    await client.query('begin');
    try {
      await client.query('set local role authenticated');
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
        profileId,
      ]);
      const value = await fn(client);
      await client.query('commit');
      return value;
    } catch (error) {
      await client.query('rollback');
      throw error;
    }
  });
}

export type StaffAccount = {
  profile_id: string;
  password_hash: string;
  full_name: string;
  email: string;
  is_superadmin: boolean;
};

export async function lookupStaff(email: string): Promise<StaffAccount | null> {
  if (!isolatedCatalogConfigured()) return null;
  return withAppRole(async (client) => {
    const result = await client.query<StaffAccount>(
      `select profile_id, password_hash, full_name, email, is_superadmin
       from public.ff_isolated_staff_lookup($1)`,
      [email]
    );
    return result.rows[0] ?? null;
  });
}

export type StaffSession = {
  profile_id: string;
  full_name: string;
  email: string;
  is_superadmin: boolean;
};

export async function loadStaffSession(profileId: string): Promise<StaffSession | null> {
  if (!isolatedCatalogConfigured()) return null;
  return withAppRole(async (client) => {
    const result = await client.query<StaffSession>(
      `select profile_id, full_name, email, is_superadmin
       from public.ff_isolated_staff_session($1)`,
      [profileId]
    );
    return result.rows[0] ?? null;
  });
}
