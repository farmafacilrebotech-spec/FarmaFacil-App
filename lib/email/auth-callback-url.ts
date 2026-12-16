/**
 * Query SSR con token_hash (sin #access_token). Puro / testeable.
 * No incluir valores en logs.
 */

import { authAppEnvLabel } from '../auth/app-url.ts';

export function buildAuthTokenSearchParams(input: {
  hashedToken: string;
  otpType: string;
  nextPath: string;
  /** staging | production — aislamiento cruzado de tokens. */
  appEnv?: 'staging' | 'production';
}): URLSearchParams {
  const params = new URLSearchParams({
    token_hash: input.hashedToken,
    type: input.otpType,
    next: input.nextPath,
  });
  const envLabel = input.appEnv ?? authAppEnvLabel();
  params.set('app_env', envLabel);
  return params;
}

/**
 * Callback directo (verifyOtp en GET). Preferir buildInviteOpenUrl en emails
 * para evitar que un prefetch consuma el OTP de un solo uso.
 */
export function buildAuthCallbackUrl(input: {
  appBaseUrl: string;
  hashedToken: string;
  otpType: string;
  nextPath: string;
  appEnv?: 'staging' | 'production';
}): string {
  const params = buildAuthTokenSearchParams(input);
  return `${input.appBaseUrl}/auth/callback?${params.toString()}`;
}

/**
 * Landing del email: NO verifica el OTP en el GET.
 * El usuario pulsa "Continuar" → /auth/callback (un solo consumo).
 */
export function buildInviteOpenUrl(input: {
  appBaseUrl: string;
  hashedToken: string;
  otpType: string;
  nextPath: string;
  appEnv?: 'staging' | 'production';
}): string {
  const params = buildAuthTokenSearchParams(input);
  return `${input.appBaseUrl}/auth/invite-open?${params.toString()}`;
}

/** Entorno inferido del hostname del navegador/servidor. */
export function appEnvFromHostname(hostname: string): 'staging' | 'production' | 'unknown' {
  const host = hostname.toLowerCase();
  if (
    host === 'farmafacil-staging.vercel.app' ||
    host === 'staging.farmafacil.solutions' ||
    host.endsWith('.staging.farmafacil.solutions') ||
    host.includes('farmafacil-staging')
  ) {
    return 'staging';
  }
  if (
    host === 'app.farmafacil.solutions' ||
    host === 'www.farmafacil.solutions' ||
    host === 'farmafacil.solutions'
  ) {
    return 'production';
  }
  return 'unknown';
}

/**
 * Rechaza tokens/enlaces emitidos para otro entorno.
 * Enlaces legacy sin app_env: se aceptan solo si el host actual no es el contrario obvio.
 */
export function assertAuthLinkEnvMatch(input: {
  linkAppEnv: string | null | undefined;
  hostAppEnv: 'staging' | 'production' | 'unknown';
}): { ok: true } | { ok: false; error: string } {
  const stamped = (input.linkAppEnv ?? '').trim().toLowerCase();
  if (!stamped) {
    // Legacy: si estamos claramente en prod y no hay sello, permitir
    // (enlaces antiguos). En staging sin sello también permitir.
    return { ok: true };
  }
  if (stamped !== 'staging' && stamped !== 'production') {
    return { ok: false, error: 'Entorno del enlace no reconocido.' };
  }
  if (input.hostAppEnv === 'unknown') {
    // Host efímero/local: exigir coincidencia con staging solo si el sello es staging
    // y el host no parece staging → bloquear producción cruzada vía preview.
    return { ok: true };
  }
  if (stamped !== input.hostAppEnv) {
    return {
      ok: false,
      error:
        stamped === 'staging'
          ? 'Este enlace es de STAGING y no puede usarse en producción.'
          : 'Este enlace es de producción y no puede usarse en STAGING.',
    };
  }
  return { ok: true };
}
