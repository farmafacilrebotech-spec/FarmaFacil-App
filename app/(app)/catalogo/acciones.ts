'use server';

import { spawn } from 'node:child_process';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { isolatedCatalogConfigured } from '@/lib/catalog/isolated-env';
import { loadSyncStatus } from '@/lib/catalog/master-admin';

export async function startIsolatedSyncAction(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isolatedCatalogConfigured()) {
    return { ok: false, error: 'Esta acción solo existe en la base de pruebas.' };
  }
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return { ok: false, error: 'Solo el SuperAdmin Total puede sincronizar.' };
  }
  const status = await loadSyncStatus(access.staff.profile_id);
  const openRuns = Array.isArray(status.openRuns) ? status.openRuns : [];
  if (openRuns.length > 0) {
    return { ok: false, error: 'Ya hay una sincronización en curso.' };
  }
  const env = { ...process.env };
  delete env.NEXT_PUBLIC_SUPABASE_URL;
  delete env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  delete env.DATABASE_URL;
  env.FF_APP_ENV = 'isolated';
  const child = spawn(
    process.execPath,
    ['--experimental-strip-types', 'scripts/cima-sync.ts', 'incremental'],
    {
      cwd: process.cwd(),
      detached: true,
      stdio: 'ignore',
      env,
    }
  );
  child.unref();
  return { ok: true };
}
