/**
 * Enlace de recuperación con token_hash.
 * No usa PKCE: el destinatario puede abrirlo en otro navegador o dispositivo.
 * El GET de /auth/recovery-open no consume el OTP (evita prefetch del correo).
 */

import { authAppEnvLabel } from './app-url.ts';
import { safePasswordRecoveryNextPath } from './password-recovery-shared.ts';

export function buildPasswordRecoveryOpenUrl(input: {
  appBaseUrl: string;
  hashedToken: string;
  nextPath?: string | null;
  appEnv?: 'staging' | 'production';
}): string {
  const base = input.appBaseUrl.replace(/\/$/, '');
  const params = new URLSearchParams({
    token_hash: input.hashedToken,
    type: 'recovery',
    app_env: input.appEnv ?? authAppEnvLabel(),
  });
  const nextPath = safePasswordRecoveryNextPath(input.nextPath);
  if (nextPath) params.set('next', nextPath);
  return `${base}/auth/recovery-open?${params.toString()}`;
}

export function isMissingAuthUserError(message: string): boolean {
  const msg = message.toLowerCase();
  return (
    msg.includes('user not found') ||
    msg.includes('unable to find user') ||
    msg.includes('user with this email not found')
  );
}
