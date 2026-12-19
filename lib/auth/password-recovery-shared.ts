/**
 * Utilidades puras de recuperación de contraseña (sin I/O).
 * Compartidas por cliente (forgot-password) y servidor (SuperAdmin).
 */

/** Solo rutas internas de cuenta cliente; evita open redirect. */
export function safePasswordRecoveryNextPath(
  next: string | null | undefined
): string | null {
  if (!next) return null;
  const path = next.trim();
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return null;
  }
  if (path === '/cuenta' || path.startsWith('/cuenta/')) return path;
  if (/^\/e\/[a-z0-9]+\/cuenta(\/[\w-]*)*$/i.test(path)) return path;
  return null;
}

/** Opcional: sella el entorno en el redirect (aislamiento staging/prod). */
export function buildPasswordRecoveryRedirectTo(
  appOrigin: string,
  appEnv?: 'staging' | 'production',
  nextPath?: string | null
): string {
  const base = appOrigin.replace(/\/$/, '');
  const params = new URLSearchParams();
  if (appEnv) params.set('app_env', appEnv);
  const safeNext = safePasswordRecoveryNextPath(nextPath);
  if (safeNext) params.set('next', safeNext);
  const query = params.toString();
  return query ? `${base}/auth/recovery?${query}` : `${base}/auth/recovery`;
}

export function isValidRecoveryEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  return Boolean(email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
}

export type PasswordRecoveryErrorCode =
  | 'not_configured'
  | 'rate_limit'
  | 'technical'
  | 'validation';

export function mapPasswordRecoveryAuthError(
  message: string
): { error: string; code: PasswordRecoveryErrorCode } {
  const msg = message.toLowerCase();
  if (
    msg.includes('rate') ||
    msg.includes('too many') ||
    msg.includes('limit') ||
    msg.includes('security purposes') ||
    msg.includes('only request this after') ||
    msg.includes('once every')
  ) {
    return {
      error:
        'Se han enviado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.',
      code: 'rate_limit',
    };
  }
  return {
    error:
      'No se ha podido iniciar la recuperación de contraseña. Inténtalo de nuevo más tarde.',
    code: 'technical',
  };
}

export const RECOVERY_REQUEST_SUCCESS_MESSAGE =
  'Si existe una cuenta asociada a este email, recibirás un enlace para restablecer tu contraseña.';

/**
 * ¿La URL de /auth/recovery trae material de Auth (query o fragment)?
 * Debe evaluarse ANTES de createBrowserClient (puede consumir el hash).
 */
export function recoveryUrlHasAuthMaterial(input: {
  search: string;
  hash: string;
}): boolean {
  const params = new URLSearchParams(
    input.search.startsWith('?') ? input.search.slice(1) : input.search
  );
  if (
    params.get('code') ||
    params.get('token_hash') ||
    params.get('tokenHash')
  ) {
    return true;
  }
  const hash = input.hash.startsWith('#') ? input.hash.slice(1) : input.hash;
  if (!hash) return false;
  const hp = new URLSearchParams(hash);
  return Boolean(
    hp.get('access_token') ||
      hp.get('type') === 'recovery' ||
      hash.includes('access_token')
  );
}
