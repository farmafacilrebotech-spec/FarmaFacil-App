/**
 * Base URL para QR / enlaces operativos escaneables (kiosko, ticket, entrypoint).
 *
 * Distinto de `getAppBaseUrl()` (Auth/emails): en NODE_ENV=production Auth descarta
 * `*.vercel.app` y cae a producción. Si los QR usaran eso en staging, el APK TEST
 * mostraría app.farmafacil.solutions.
 */

import {
  CANONICAL_PRODUCTION_APP_URL,
  getAppBaseUrl,
} from './app-url.ts';

export const STAGING_PUBLIC_APP_URL = 'https://farmafacil-staging.vercel.app';

export function isStagingPublicFacingEnv(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const flag = (env.FF_APP_ENV ?? env.NEXT_PUBLIC_APP_ENV ?? '')
    .trim()
    .toLowerCase();
  if (flag === 'staging') return true;
  const configured = (
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    env.APP_URL?.trim() ||
    ''
  ).toLowerCase();
  return configured.includes('farmafacil-staging');
}

/**
 * Host para QR y deep-links de cliente. Staging → farmafacil-staging.vercel.app.
 * Producción → canónico. Nunca mezcla staging operativo con producción.
 */
export function publicFacingAppBaseUrl(
  env: NodeJS.ProcessEnv = process.env
): string {
  if (isStagingPublicFacingEnv(env)) {
    const configured = (
      env.NEXT_PUBLIC_APP_URL?.trim() ||
      env.APP_URL?.trim() ||
      ''
    ).replace(/\/$/, '');
    if (configured && /farmafacil-staging/i.test(configured)) {
      return configured;
    }
    return STAGING_PUBLIC_APP_URL;
  }

  const base = getAppBaseUrl();
  if (base) return base.replace(/\/$/, '');
  return CANONICAL_PRODUCTION_APP_URL.replace(/\/$/, '');
}
