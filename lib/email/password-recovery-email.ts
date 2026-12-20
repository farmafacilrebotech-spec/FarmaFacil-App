import { sendTransactionalEmail } from '@/lib/email/send';
import { assertCorporateEmailRecipientsAllowed } from '@/lib/email/send-recipient-allowlist';
import { applyStagingEmailSubjectPrefix } from '@/lib/email/send-config';
import { isStagingAppEnv } from '@/lib/auth/app-url';
import { FF_EMAIL_CHROME } from '@/lib/email/corporate-templates';

/**
 * Nombre visible exclusivo de la recuperación de contraseña.
 * La dirección se toma de EMAIL_FROM; no se cambia la variable ni otros circuitos.
 */
export const PASSWORD_RECOVERY_FROM_NAME = 'FarmaFácil | Seguridad';

export const PASSWORD_RECOVERY_SUBJECT = 'Restablece tu contraseña';

export const PASSWORD_RECOVERY_LOGO_URL = FF_EMAIL_CHROME.logoUrl;

const FONT = 'Arial,Helvetica,sans-serif';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Conserva la dirección ya configurada en el entorno y cambia solo el nombre visible.
 */
export function passwordRecoveryFromHeader(
  emailFrom: string | null | undefined
): string | null {
  const raw = emailFrom?.trim() ?? '';
  if (!raw) return null;
  const angled = raw.match(/<([^<>]+)>/);
  const address = (angled?.[1] ?? raw).trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) return null;
  return `${PASSWORD_RECOVERY_FROM_NAME} <${address}>`;
}

export function buildPasswordRecoveryEmailHtml(input: {
  actionUrl: string;
  email: string;
  staging?: boolean;
}): string {
  const stagingBanner = input.staging
    ? `<tr><td style="background-color:#FFF3CD;border-bottom:1px solid #E0C36A;padding:10px 32px;font-family:${FONT};font-size:12px;font-weight:700;color:#5C4A00;text-align:center;">CORREO DE PRUEBAS (STAGING) — FarmaFácil</td></tr>`
    : '';
  const actionUrl = escapeHtml(input.actionUrl);
  const email = escapeHtml(input.email.trim());
  const emailFragment = email
    ? ` (<span style="color:#1ABBB3;">${email}</span>)`
    : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="x-ua-compatible" content="ie=edge" />
  <title>Restablece tu contraseña</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f4f6;width:100%;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
          ${stagingBanner}
          <tr>
            <td align="center" bgcolor="#1ABBB3" style="background-color:#1ABBB3;padding:28px 32px;text-align:center;">
              <img src="${PASSWORD_RECOVERY_LOGO_URL}" width="56" height="56" alt="FarmaFácil" style="display:block;margin:0 auto 12px auto;border:0;outline:none;text-decoration:none;border-radius:50%;height:56px;width:56px;" />
              <p style="margin:0;font-family:${FONT};font-size:22px;font-weight:700;letter-spacing:0.02em;color:#ffffff;">
                FarmaFácil
              </p>
              <p style="margin:6px 0 0;font-family:${FONT};font-size:13px;color:#ccfbf1;">
                Tu farmacia, más cerca de tus clientes
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 32px 8px;font-family:${FONT};color:#111827;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;line-height:1.3;color:#111827;">
                Restablece tu contraseña
              </h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#374151;">
                Hemos recibido una solicitud para establecer una nueva contraseña y volver a acceder a tu cuenta de FarmaFácil${emailFragment}.
              </p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.55;color:#374151;">
                Pulsa el botón siguiente para continuar. El enlace caduca por seguridad; si deja de funcionar, solicita uno nuevo desde la aplicación.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 28px;">
                <tr>
                  <td align="center" bgcolor="#1ABBB3" style="border-radius:8px;background-color:#1ABBB3;">
                    <a href="${actionUrl}"
                       style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Establecer nueva contraseña
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:#6b7280;">
                Si el botón no funciona, abre el <a href="${actionUrl}" style="color:#1ABBB3;text-decoration:underline;">enlace para restablecerla</a>.
              </p>
              <p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#6b7280;">
                Si no has solicitado este cambio, puedes ignorar este mensaje. Tu contraseña no se modificará.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px;border-top:1px solid #e5e7eb;font-family:${FONT};">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#9ca3af;text-align:center;">
                <a href="https://www.farmafacil.solutions" style="color:#9ca3af;text-decoration:none;">www.farmafacil.solutions</a>
                ·
                <a href="mailto:soporte@farmafacil.solutions" style="color:#9ca3af;text-decoration:none;">soporte@farmafacil.solutions</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildPasswordRecoveryEmailText(input: {
  actionUrl: string;
  email: string;
}): string {
  const email = input.email.trim();
  const account = email
    ? `tu cuenta de FarmaFácil (${email})`
    : 'tu cuenta de FarmaFácil';
  return [
    'Restablece tu contraseña',
    '',
    `Hemos recibido una solicitud para establecer una nueva contraseña y volver a acceder a ${account}.`,
    '',
    'Abre este enlace para continuar:',
    input.actionUrl,
    '',
    'Si no has solicitado este cambio, puedes ignorar este mensaje. Tu contraseña no se modificará.',
    '',
    'www.farmafacil.solutions',
    'soporte@farmafacil.solutions',
  ].join('\n');
}

export async function sendPasswordRecoveryEmail(input: {
  to: string;
  actionUrl: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const allow = assertCorporateEmailRecipientsAllowed([input.to]);
  if (!allow.ok) {
    return { ok: false, error: allow.error };
  }

  const staging = isStagingAppEnv();
  const subject = applyStagingEmailSubjectPrefix(PASSWORD_RECOVERY_SUBJECT);
  const html = buildPasswordRecoveryEmailHtml({
    actionUrl: input.actionUrl,
    email: input.to,
    staging,
  });
  const text = buildPasswordRecoveryEmailText({
    actionUrl: input.actionUrl,
    email: input.to,
  });
  const from =
    passwordRecoveryFromHeader(process.env.EMAIL_FROM) ?? undefined;

  const sent = await sendTransactionalEmail({
    to: input.to,
    subject,
    html,
    text,
    ...(from ? { from } : {}),
    applyStagingSubjectPrefix: false,
  });
  if (!sent.ok) return { ok: false, error: sent.error };
  return { ok: true };
}
