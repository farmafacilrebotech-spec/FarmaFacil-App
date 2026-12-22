import { isolatedCatalogConfigured } from './isolated-env.ts';

const PRODUCTION_MARKERS = ['gsnohwsvjxpjfcsstnfd', 'app.farmafacil.solutions'];
const STAGING_MARKERS = ['dazfdcjscnpfvhcyjddt', 'farmafacil-staging'];

function haystack(env: NodeJS.ProcessEnv): string {
  return [
    env.DATABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_APP_URL,
    env.APP_URL,
    env.FF_SUPABASE_TARGET,
    env.NEXT_PUBLIC_APP_ENV,
    env.FF_APP_ENV,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function catalogRuntimeContainsProduction(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const text = haystack(env);
  return PRODUCTION_MARKERS.some((marker) => text.includes(marker));
}

/**
 * Maestro en STAGING. Producción queda cerrada aunque exista DATABASE_URL.
 * El modo aislado local sigue mandando cuando está configurado.
 */
export function stagingMasterCatalogConfigured(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (isolatedCatalogConfigured(env)) return false;
  if (catalogRuntimeContainsProduction(env)) return false;
  const text = haystack(env);
  const stagingMarked = STAGING_MARKERS.some((marker) => text.includes(marker));
  const explicit =
    (env.FF_CATALOG_MASTER_STAGING ?? '').trim() === '1' ||
    (env.FF_SUPABASE_TARGET ?? '').trim() === 'staging' ||
    (env.NEXT_PUBLIC_APP_ENV ?? '').trim() === 'staging' ||
    (env.FF_APP_ENV ?? '').trim() === 'staging';
  if (!stagingMarked && !explicit) return false;
  const raw = (env.DATABASE_URL ?? '').trim();
  if (!raw) return false;
  if (PRODUCTION_MARKERS.some((marker) => raw.toLowerCase().includes(marker))) {
    return false;
  }
  if (!raw.toLowerCase().includes('dazfdcjscnpfvhcyjddt')) return false;
  return true;
}

export function masterCatalogUiEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return isolatedCatalogConfigured(env) || stagingMasterCatalogConfigured(env);
}
