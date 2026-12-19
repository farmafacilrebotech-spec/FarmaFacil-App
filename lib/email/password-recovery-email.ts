import { sendTransactionalEmail } from '@/lib/email/send';
import { assertCorporateEmailRecipientsAllowed } from '@/lib/email/send-recipient-allowlist';
import { applyStagingEmailSubjectPrefix } from '@/lib/email/send-config';
import { isStagingAppEnv } from '@/lib/auth/app-url';
import {
  FF_EMAIL_CHROME,
  FF_EMAIL_FONT,
} from '@/lib/email/corporate-templates';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPasswordRecoveryEmailHtml(input: {
  actionUrl: string;
  staging?: boolean;
}): string {
  const stagingBanner = input.staging
    ? `<tr><td style="background-color:#FFF3CD;border-bottom:1px solid #E0C36A;padding:10px 32px;font-family:${FF_EMAIL_FONT};font-size:12px;font-weight:700;color:#5C4A00;text-align:center;">CORREO DE PRUEBAS (STAGING) — FarmaFácil</td></tr>`
    : '';
  const actionUrl = escapeHtml(input.actionUrl);

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /><title>Restablece tu contraseña</title></head>
<body style="margin:0;padding:0;background-color:#F8FAFC;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F8FAFC;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid #E7EEF3;">
          ${stagingBanner}
          <tr>
            <td align="center" style="background-color:#111827;padding:28px 32px;">
              <img src="${FF_EMAIL_CHROME.logoUrl}" width="56" height="56" alt="FarmaFácil" style="display:block;margin:0 auto 12px auto;border:0;" />
              <div style="font-family:${FF_EMAIL_FONT};font-size:20px;font-weight:700;color:#FFFFFF;">FarmaFácil</div>
            </td>
          </tr>
          <tr><td style="background-color:${FF_EMAIL_CHROME.turquoise};height:4px;font-size:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:32px;font-family:${FF_EMAIL_FONT};color:#111827;">
              <h1 style="margin:0 0 16px 0;font-size:22px;">Restablece tu contraseña</h1>
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.55;">
                Hemos recibido una solicitud para restablecer la contraseña de tu cuenta FarmaFácil.
                El enlace caduca en poco tiempo y solo puede usarse una vez.
              </p>
              <p style="margin:28px 0;text-align:center;">
                <a href="${actionUrl}" style="display:inline-block;background-color:${FF_EMAIL_CHROME.turquoise};color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 28px;border-radius:999px;">Elegir nueva contraseña</a>
              </p>
              <p style="margin:0;font-size:13px;line-height:1.5;color:#6B7280;">
                Si no pediste este cambio, puedes ignorar este mensaje.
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

export async function sendPasswordRecoveryEmail(input: {
  to: string;
  actionUrl: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const allow = assertCorporateEmailRecipientsAllowed([input.to]);
  if (!allow.ok) {
    return { ok: false, error: allow.error };
  }

  const staging = isStagingAppEnv();
  const subject = applyStagingEmailSubjectPrefix(
    'Restablece tu contraseña FarmaFácil'
  );
  const html = buildPasswordRecoveryEmailHtml({
    actionUrl: input.actionUrl,
    staging,
  });
  const text = [
    'Restablece tu contraseña de FarmaFácil',
    '',
    'Abre este enlace para elegir una nueva contraseña:',
    input.actionUrl,
    '',
    'Si no pediste este cambio, puedes ignorar este mensaje.',
  ].join('\n');

  const sent = await sendTransactionalEmail({
    to: input.to,
    subject,
    html,
    text,
    applyStagingSubjectPrefix: false,
  });
  if (!sent.ok) return { ok: false, error: sent.error };
  return { ok: true };
}
