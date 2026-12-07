import { isolatedCatalogConfigured } from './isolated-env.ts';

const PRODUCTION_MARKERS = ['gsnohwsvjxpjfcsstnfd', 'app.farmafacil.solutions'];
const STAGING_MARKERS = ['dazfdcjscnpfvhcyjddt', 'farmafacil-staging', 'staging.farmafacil'];

/**
 * La integración en STAGING permanece cerrada. El modo se reconoce para
 * poder abrirlo en una fase posterior sin atarlo al puerto 3080 ni al
 * nombre farmafacil_cima_a1.
 */
export const STAGING_INTEGRATION_OPEN = false;

export type CatalogTarget =
  | { mode: 'isolated'; databaseName: 'farmafacil_cima_a1' }
  | { mode: 'prepared-local'; databaseName: string }
  | { mode: 'staging'; databaseName: string };

export function containsForbiddenTarget(value: string): boolean {
  const text = value.toLowerCase();
  return PRODUCTION_MARKERS.some((marker) => text.includes(marker));
}

export function containsStagingTarget(value: string): boolean {
  const text = value.toLowerCase();
  return STAGING_MARKERS.some((marker) => text.includes(marker));
}

function databaseNameOf(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') return null;
    const name = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    return name || null;
  } catch {
    return null;
  }
}

function preparedLocalTarget(env: NodeJS.ProcessEnv): CatalogTarget | null {
  if ((env.FF_CATALOG_TARGET_CONFIRM ?? '').trim() !== 'preparado') return null;
  if ((env.FF_CATALOG_TARGET_SECRET ?? '').trim().length < 32) return null;
  const raw = (env.FF_CATALOG_DATABASE_URL ?? '').trim();
  if (!raw || containsForbiddenTarget(raw) || containsStagingTarget(raw)) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') return null;
  if (parsed.hostname !== '127.0.0.1') return null;
  const databaseName = databaseNameOf(raw);
  if (!databaseName || !/^farmafacil_cima_prep_[0-9]{8}$/.test(databaseName)) return null;
  return { mode: 'prepared-local', databaseName };
}

function stagingTarget(env: NodeJS.ProcessEnv, stagingOpen: boolean): CatalogTarget | null {
  if (!stagingOpen) return null;
  if ((env.FF_CATALOG_TARGET ?? '').trim() !== 'staging') return null;
  if ((env.FF_CATALOG_TARGET_CONFIRM ?? '').trim() !== 'staging-autorizado') return null;
  if ((env.FF_CATALOG_ALLOW_STAGING ?? '').trim() !== '1') return null;
  if ((env.FF_CATALOG_TARGET_SECRET ?? '').trim().length < 32) return null;
  const raw = (env.FF_CATALOG_DATABASE_URL ?? '').trim();
  if (!raw || containsForbiddenTarget(raw) || !containsStagingTarget(raw)) return null;
  const databaseName = databaseNameOf(raw);
  if (!databaseName || databaseName === 'farmafacil_cima_a1') return null;
  return { mode: 'staging', databaseName };
}

/** El puerto 3080 no interviene. La base histórica sigue siendo el modo aislado. */
export function resolveCatalogTarget(
  env: NodeJS.ProcessEnv = process.env,
  options: { stagingOpen?: boolean } = {}
): CatalogTarget | null {
  if (isolatedCatalogConfigured(env)) {
    return { mode: 'isolated', databaseName: 'farmafacil_cima_a1' };
  }
  const prepared = preparedLocalTarget(env);
  if (prepared) return prepared;
  return stagingTarget(env, options.stagingOpen ?? STAGING_INTEGRATION_OPEN);
}
