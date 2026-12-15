/**
 * URL pública canónica de la app (auth, emails, callbacks).
 *
 * - Producción FarmaFácil: app.farmafacil.solutions
 * - STAGING estable: farmafacil-staging.vercel.app (o staging.farmafacil.solutions)
 * - Previews efímeros (*.vercel.app aleatorios): no usar en Auth/emails → canónico prod
 */

export const CANONICAL_PRODUCTION_APP_URL =
  'https://app.farmafacil.solutions';

export const STAGING_APP_URL = 'https://farmafacil-staging.vercel.app';

function stripTrailingSlash(url: string): string {
  return url.replace(/\/$/, '');
}

export function isLocalHost(url: string): boolean {
  return /localhost|127\.0\.0\.1/i.test(url);
}

/** Hosts de despliegue efímero: no válidos para enlaces de Auth (salvo staging estable). */
export function isEphemeralDeployHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host.endsWith('.vercel.app') ||
    host.endsWith('.netlify.app') ||
    host === 'vercel.app' ||
    host === 'netlify.app'
  );
}

/** Hosts STAGING estables permitidos en Auth/emails aunque sean *.vercel.app. */
export function isStableStagingAppHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'farmafacil-staging.vercel.app' ||
    host === 'staging.farmafacil.solutions' ||
    host.endsWith('.staging.farmafacil.solutions')
  );
}

export function isStagingAppEnv(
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
  return (
    configured.includes('farmafacil-staging') ||
    configured.includes('staging.farmafacil.solutions')
  );
}

/** Etiqueta de entorno para sellar enlaces Auth (aislamiento cruzado). */
export function authAppEnvLabel(
  env: NodeJS.ProcessEnv = process.env
): 'staging' | 'production' {
  return isStagingAppEnv(env) ? 'staging' : 'production';
}

/**
 * URL base para redirects Auth / emails.
 * - STAGING: conserva farmafacil-staging.vercel.app (nunca reescribe a prod).
 * - Producción: NEXT_PUBLIC_APP_URL | APP_URL si es estable; preview efímero → canónico.
 * - Desarrollo: configurada o http://localhost:3000.
 */
export function getAppBaseUrl(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const configured = (
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    env.APP_URL?.trim() ||
    ''
  ).replace(/\/$/, '');

  if (isStagingAppEnv(env)) {
    if (configured && !isLocalHost(configured)) {
      try {
        const host = new URL(configured).hostname;
        if (isStableStagingAppHost(host) || /farmafacil-staging/i.test(host)) {
          return stripTrailingSlash(configured);
        }
      } catch {
        /* fall through to default staging URL */
      }
    }
    return STAGING_APP_URL;
  }

  if (env.NODE_ENV === 'production') {
    if (configured && !isLocalHost(configured)) {
      try {
        const host = new URL(configured).hostname;
        if (isStableStagingAppHost(host)) {
          // Misconfiguration: staging host without staging env flags → still keep staging
          // to avoid issuing staging tokens into production CTAs.
          console.warn(
            '[app-url] Host STAGING detectado; se conserva (no reescribir a producción)',
            host
          );
          return stripTrailingSlash(configured);
        }
        if (!isEphemeralDeployHost(host)) {
          return stripTrailingSlash(configured);
        }
        console.warn(
          '[app-url] URL de preview ignorada para Auth; se usa el dominio canónico',
          host
        );
      } catch {
        console.warn('[app-url] URL de app inválida; se usa el dominio canónico');
      }
    } else if (!configured) {
      console.warn(
        '[app-url] NEXT_PUBLIC_APP_URL/APP_URL ausente; se usa el dominio canónico'
      );
    } else {
      console.error('[app-url] URL localhost no permitida en producción');
      return null;
    }
    return CANONICAL_PRODUCTION_APP_URL;
  }

  if (configured) return stripTrailingSlash(configured);
  return 'http://localhost:3000';
}
