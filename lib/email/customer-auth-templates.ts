/**
 * Plantillas Auth cliente (confirmación / recuperación) en castellano
 * e identidad FarmaFácil. Copiar al panel Supabase → Authentication →
 * Email Templates (proyecto STAGING). Variables Go: {{ .ConfirmationURL }}
 */

import {
  FF_EMAIL_BRAND as BRAND,
  FF_EMAIL_FONT,
  FF_LOGO_URL,
} from './corporate-templates.ts';

const font = FF_EMAIL_FONT;

function wrapAuthEmail(opts: {
  title: string;
  introHtml: string;
  ctaLabel: string;
  staging?: boolean;
}): string {
  const logoUrl = FF_LOGO_URL;
  const stagingBanner = opts.staging
    ? `<tr><td style="background-color:#FFF3CD;border-bottom:1px solid #E0C36A;padding:10px 32px;font-family:${font};font-size:12px;font-weight:700;color:#5C4A00;text-align:center;">CORREO DE PRUEBAS (STAGING) — FarmaFácil</td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${opts.title}</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND.grayBg};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background-color:${BRAND.grayBg};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;width:100%;max-width:600px;background-color:${BRAND.card};border:1px solid ${BRAND.silver};">
          ${stagingBanner}
          <tr>
            <td align="center" style="background-color:${BRAND.header};padding:28px 32px;text-align:center;">
              <img src="${logoUrl}" width="56" height="56" alt="FarmaFácil" style="display:block;margin:0 auto 12px auto;border:0;height:56px;width:56px;" />
              <div style="font-family:${font};font-size:20px;font-weight:700;color:${BRAND.white};">FarmaFácil</div>
              <div style="font-family:${font};font-size:12px;color:${BRAND.silver};margin-top:6px;">Tu farmacia, más cerca de tus clientes</div>
            </td>
          </tr>
          <tr><td style="background-color:${BRAND.turquoise};height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
          <tr>
            <td style="padding:32px;font-family:${font};color:${BRAND.text};">
              <h1 style="margin:0 0 20px 0;font-size:22px;font-weight:700;color:${BRAND.header};">${opts.title}</h1>
              ${opts.introHtml}
              <p style="margin:28px 0;text-align:center;">
                <a href="{{ .ConfirmationURL }}" style="display:inline-block;background-color:${BRAND.turquoise};color:#ffffff;text-decoration:none;font-family:${font};font-size:15px;font-weight:700;padding:14px 28px;border-radius:999px;">${opts.ctaLabel}</a>
              </p>
              <p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:${BRAND.muted};">
                Si el botón no funciona, copia y pega este enlace en tu navegador:<br />
                <span style="word-break:break-all;color:${BRAND.text};">{{ .ConfirmationURL }}</span>
              </p>
              <p style="margin:24px 0 0 0;font-size:13px;line-height:1.5;color:${BRAND.muted};">
                Si no creaste una cuenta en FarmaFácil, puedes ignorar este mensaje.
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

/** Confirm signup — asunto: Confirma tu cuenta FarmaFácil */
export function buildCustomerConfirmSignupEmailHtml(options?: {
  staging?: boolean;
}): string {
  return wrapAuthEmail({
    title: 'Confirma tu cuenta',
    staging: options?.staging === true,
    ctaLabel: 'Confirmar correo',
    introHtml: `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.55;">
      Hola,
    </p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.55;">
      Gracias por registrarte en FarmaFácil. Para activar tu cuenta y continuar
      con tu farmacia, confirma tu correo electrónico.
    </p>`,
  });
}

/** Reset password — asunto: Restablece tu contraseña FarmaFácil */
export function buildCustomerResetPasswordEmailHtml(options?: {
  staging?: boolean;
}): string {
  return wrapAuthEmail({
    title: 'Restablece tu contraseña',
    staging: options?.staging === true,
    ctaLabel: 'Elegir nueva contraseña',
    introHtml: `<p style="margin:0 0 16px 0;font-size:15px;line-height:1.55;">
      Hola,
    </p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.55;">
      Hemos recibido una solicitud para restablecer la contraseña de tu cuenta FarmaFácil.
      El enlace caduca en poco tiempo por seguridad.
    </p>`,
  });
}

export const CUSTOMER_AUTH_EMAIL_SUBJECTS = {
  confirmSignup: 'Confirma tu cuenta FarmaFácil',
  confirmSignupStaging: '[PRUEBA STAGING] Confirma tu cuenta FarmaFácil',
  resetPassword: 'Restablece tu contraseña FarmaFácil',
  resetPasswordStaging: '[PRUEBA STAGING] Restablece tu contraseña FarmaFácil',
} as const;
