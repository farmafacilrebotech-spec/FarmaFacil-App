import { createAdminClient } from '@/lib/supabase/admin';
import { authAppEnvLabel, getAppBaseUrl } from '@/lib/auth/app-url';
import {
  isValidRecoveryEmail,
  mapPasswordRecoveryAuthError,
} from '@/lib/auth/password-recovery-shared';
import {
  buildPasswordRecoveryOpenUrl,
  isMissingAuthUserError,
} from '@/lib/auth/password-recovery-link';
import { sendPasswordRecoveryEmail } from '@/lib/email/password-recovery-email';

/** @deprecated Prefer getAppBaseUrl — se mantiene el nombre por callers existentes. */
export function getPasswordRecoveryAppUrl(): string | null {
  return getAppBaseUrl();
}

export type PasswordRecoveryRequestResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      code?: 'not_configured' | 'rate_limit' | 'technical' | 'validation';
    };

/**
 * Dispara el email de recuperación con token_hash (Admin generateLink + Resend).
 * No usa PKCE: el enlace funciona aunque se abra en otro navegador.
 * generateLink no envía el correo de Auth; el envío lo hace FarmaFácil.
 *
 * No revela si el email existe. Los errores técnicos / rate limit NO se
 * convierten en éxito.
 */
export async function requestPasswordRecoveryEmail(
  rawEmail: string,
  nextPath?: string | null
): Promise<PasswordRecoveryRequestResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!isValidRecoveryEmail(email)) {
    return {
      ok: false,
      error: 'El email no es válido.',
      code: 'validation',
    };
  }

  const appUrl = getPasswordRecoveryAppUrl();
  if (!appUrl) {
    console.error('[password-recovery] APP URL no configurada');
    return {
      ok: false,
      error:
        'No se ha podido iniciar la recuperación (configuración de URL incompleta).',
      code: 'not_configured',
    };
  }

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo: `${appUrl}/auth/recovery` },
    });

    if (error) {
      if (isMissingAuthUserError(error.message)) {
        return { ok: true };
      }
      console.error('[password-recovery] generateLink', error.message);
      return { ok: false, ...mapPasswordRecoveryAuthError(error.message) };
    }

    const hashedToken = data?.properties?.hashed_token?.trim() ?? '';
    if (!hashedToken) {
      console.error('[password-recovery] generateLink sin hashed_token');
      return {
        ok: false,
        error:
          'No se ha podido iniciar la recuperación de contraseña. Inténtalo de nuevo más tarde.',
        code: 'technical',
      };
    }

    const actionUrl = buildPasswordRecoveryOpenUrl({
      appBaseUrl: appUrl,
      hashedToken,
      nextPath,
      appEnv: authAppEnvLabel(),
    });

    const sent = await sendPasswordRecoveryEmail({
      to: email,
      actionUrl,
    });
    if (!sent.ok) {
      console.error('[password-recovery] send failed');
      return {
        ok: false,
        error:
          'No se ha podido iniciar la recuperación de contraseña. Inténtalo de nuevo más tarde.',
        code: 'technical',
      };
    }

    return { ok: true };
  } catch (err) {
    console.error('[password-recovery] unexpected', err);
    return {
      ok: false,
      error:
        'No se ha podido iniciar la recuperación de contraseña. Inténtalo de nuevo más tarde.',
      code: 'technical',
    };
  }
}
