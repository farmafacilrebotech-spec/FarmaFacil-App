/**
 * Correos de Supabase Auth con la maqueta de la invitación de farmacia
 * (lib/email/pharmacy-invitation.ts) y el texto del 15/12 (687e052).
 * Se pegan en el panel. No cambian el alta, el callback ni los permisos.
 * Variables Go, literales: {{ .ConfirmationURL }} {{ .Token }} {{ .Email }} {{ .NewEmail }}.
 */

import { FF_EMAIL_BRAND as BRAND, FF_EMAIL_FONT } from './corporate-templates.ts';

/** Mismo archivo que la invitación de farmacia. */
const LOGO_URL =
  'https://app.farmafacil.solutions/images/logos/farmafacil-mark.png';

const CONFIRM_URL = '{{ .ConfirmationURL }}';

export type AuthEmailTemplateId =
  | 'confirm_signup'
  | 'recovery'
  | 'email_change'
  | 'reauthentication';

type AuthEmailSpec = {
  id: AuthEmailTemplateId;
  supabaseTemplate: string;
  subject: string;
  subjectStaging: string;
  title: string;
  greeting: string;
  bodyHtml: string;
  ctaLabel?: string;
  linkLabel?: string;
  codeVariable?: '{{ .Token }}';
  ignoreHtml: string;
  footer: string;
};

function stagingBanner(): string {
  return `<tr>
            <td style="background-color:#FFF3CD;border-bottom:1px solid #E0C36A;padding:10px 32px;font-family:${FF_EMAIL_FONT};font-size:12px;font-weight:700;color:#5C4A00;text-align:center;letter-spacing:0.2px;">
              CORREO DE PRUEBAS (STAGING) — Sin validez en producción
            </td>
          </tr>`;
}

function wrapAuthEmail(spec: AuthEmailSpec, staging: boolean): string {
  const font = FF_EMAIL_FONT;
  const action = spec.codeVariable
    ? `<p style="margin:0 0 28px 0;font-size:22px;line-height:1.3;font-weight:700;color:${BRAND.header};text-align:center;">
                ${spec.codeVariable}
              </p>`
    : `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;margin:0 auto 28px auto;">
                <tr>
                  <td align="center" bgcolor="${BRAND.turquoise}" style="background-color:${BRAND.turquoise};border-radius:8px;">
                    <a href="${CONFIRM_URL}"
                       style="display:inline-block;padding:14px 28px;font-family:${font};font-size:15px;font-weight:700;color:${BRAND.white};text-decoration:none;border-radius:8px;background-color:${BRAND.turquoise};">
                      ${spec.ctaLabel}
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.55;color:${BRAND.muted};">
                Si el botón no funciona, abre el <a href="${CONFIRM_URL}" style="color:${BRAND.turquoiseHover};text-decoration:underline;">${spec.linkLabel}</a>.
              </p>`;

  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${spec.title}</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td, a { font-family: Arial, Helvetica, sans-serif !important; }
  </style>
  <![endif]-->
</head>
<body style="margin:0;padding:0;background-color:${BRAND.grayBg};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background-color:${BRAND.grayBg};">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;width:100%;max-width:600px;background-color:${BRAND.card};border:1px solid ${BRAND.silver};">
          ${staging ? stagingBanner() : ''}
          <tr>
            <td align="center" style="background-color:${BRAND.header};padding:28px 32px;text-align:center;">
              <img src="${LOGO_URL}" width="56" height="56" alt="FarmaFácil" style="display:block;margin:0 auto 12px auto;border:0;outline:none;text-decoration:none;height:56px;width:56px;" />
              <div style="font-family:${font};font-size:20px;font-weight:700;color:${BRAND.white};letter-spacing:0.3px;line-height:1.3;">
                FarmaFácil
              </div>
              <div style="font-family:${font};font-size:12px;color:${BRAND.silver};margin-top:6px;letter-spacing:0.2px;line-height:1.4;">
                Tu farmacia, más cerca de tus clientes
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:${BRAND.turquoise};height:4px;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:32px 32px 8px 32px;font-family:${font};color:${BRAND.text};">
              <h1 style="margin:0 0 20px 0;font-family:${font};font-size:22px;line-height:1.3;font-weight:700;color:${BRAND.header};">
                ${spec.title}
              </h1>
              <p style="margin:0 0 16px 0;font-size:15px;line-height:1.55;color:${BRAND.text};">
                ${spec.greeting}
              </p>
              ${spec.bodyHtml}
              ${action}
              <p style="margin:0 0 24px 0;font-size:14px;line-height:1.55;color:${BRAND.muted};">
                ${spec.ignoreHtml}
              </p>
              <p style="margin:0;font-size:14px;line-height:1.55;color:${BRAND.text};">
                Equipo FarmaFácil
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px 32px;border-top:1px solid ${BRAND.silver};font-family:${font};font-size:12px;line-height:1.5;color:${BRAND.muted};text-align:center;">
              ${spec.footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

const specs: AuthEmailSpec[] = [
  {
    id: 'confirm_signup',
    supabaseTemplate: 'Confirm signup',
    subject: 'Confirma tu cuenta FarmaFácil',
    subjectStaging: '[PRUEBA STAGING] Confirma tu cuenta FarmaFácil',
    title: 'Confirma tu cuenta',
    greeting: 'Hola,',
    bodyHtml: `<p style="margin:0 0 28px 0;font-size:15px;line-height:1.55;color:${BRAND.text};">
                Gracias por registrarte en FarmaFácil. Para activar tu cuenta y continuar con tu farmacia, confirma tu correo electrónico.
              </p>`,
    ctaLabel: 'Confirmar correo',
    linkLabel: 'enlace de confirmación',
    ignoreHtml:
      'Si no creaste una cuenta en FarmaFácil, puedes ignorar este mensaje.',
    footer:
      'Este mensaje lo envía FarmaFácil. El enlace de acceso es personal y de un solo uso.',
  },
  {
    id: 'recovery',
    supabaseTemplate: 'Reset password',
    subject: 'Restablece tu contraseña FarmaFácil',
    subjectStaging: '[PRUEBA STAGING] Restablece tu contraseña FarmaFácil',
    title: 'Restablece tu contraseña',
    greeting: 'Hola,',
    bodyHtml: `<p style="margin:0 0 28px 0;font-size:15px;line-height:1.55;color:${BRAND.text};">
                Hemos recibido una solicitud para restablecer la contraseña de tu cuenta FarmaFácil. El enlace caduca en poco tiempo por seguridad.
              </p>`,
    ctaLabel: 'Elegir nueva contraseña',
    linkLabel: 'enlace para restablecerla',
    ignoreHtml:
      'Si no has solicitado este cambio, puedes ignorar este mensaje.',
    footer:
      'Este mensaje lo envía FarmaFácil. El enlace de acceso es personal y de un solo uso.',
  },
  {
    id: 'email_change',
    supabaseTemplate: 'Change email address',
    subject: 'Confirma tu nuevo correo FarmaFácil',
    subjectStaging: '[PRUEBA STAGING] Confirma tu nuevo correo FarmaFácil',
    title: 'Confirma tu nuevo correo',
    greeting: 'Hola,',
    bodyHtml: `<p style="margin:0 0 28px 0;font-size:15px;line-height:1.55;color:${BRAND.text};">
                Hay una solicitud para cambiar el correo de tu cuenta FarmaFácil, de {{ .Email }} a {{ .NewEmail }}.
              </p>`,
    ctaLabel: 'Confirmar el cambio',
    linkLabel: 'enlace de confirmación',
    ignoreHtml:
      'Si no has solicitado este cambio, puedes ignorar este mensaje.',
    footer:
      'Este mensaje lo envía FarmaFácil. El enlace de acceso es personal y de un solo uso.',
  },
  {
    id: 'reauthentication',
    supabaseTemplate: 'Reauthentication',
    subject: 'Tu código de verificación FarmaFácil',
    subjectStaging: '[PRUEBA STAGING] Tu código de verificación FarmaFácil',
    title: 'Confirma que eres tú',
    greeting: 'Hola,',
    bodyHtml: `<p style="margin:0 0 28px 0;font-size:15px;line-height:1.55;color:${BRAND.text};">
                Para continuar, introduce este código de verificación en FarmaFácil.
              </p>`,
    codeVariable: '{{ .Token }}',
    ignoreHtml:
      'Si no has solicitado este código, puedes ignorar este mensaje.',
    footer:
      'Este mensaje lo envía FarmaFácil. El código es personal y de un solo uso.',
  },
];

function specById(id: AuthEmailTemplateId): AuthEmailSpec {
  const spec = specs.find((item) => item.id === id);
  if (!spec) throw new Error(`Plantilla de auth desconocida: ${id}`);
  return spec;
}

export function buildCustomerConfirmSignupEmailHtml(options?: {
  staging?: boolean;
}): string {
  return wrapAuthEmail(specById('confirm_signup'), options?.staging === true);
}

export function buildCustomerResetPasswordEmailHtml(options?: {
  staging?: boolean;
}): string {
  return wrapAuthEmail(specById('recovery'), options?.staging === true);
}

export function buildCustomerEmailChangeEmailHtml(options?: {
  staging?: boolean;
}): string {
  return wrapAuthEmail(specById('email_change'), options?.staging === true);
}

export function buildCustomerReauthenticationEmailHtml(options?: {
  staging?: boolean;
}): string {
  return wrapAuthEmail(specById('reauthentication'), options?.staging === true);
}

export const CUSTOMER_AUTH_EMAIL_SUBJECTS = {
  confirmSignup: specById('confirm_signup').subject,
  confirmSignupStaging: specById('confirm_signup').subjectStaging,
  resetPassword: specById('recovery').subject,
  resetPasswordStaging: specById('recovery').subjectStaging,
  emailChange: specById('email_change').subject,
  emailChangeStaging: specById('email_change').subjectStaging,
  reauthentication: specById('reauthentication').subject,
  reauthenticationStaging: specById('reauthentication').subjectStaging,
} as const;

export function listCustomerAuthEmailTemplates(): Array<{
  id: AuthEmailTemplateId;
  supabaseTemplate: string;
  subject: string;
  subjectStaging: string;
  html: string;
  htmlStaging: string;
}> {
  return specs.map((spec) => ({
    id: spec.id,
    supabaseTemplate: spec.supabaseTemplate,
    subject: spec.subject,
    subjectStaging: spec.subjectStaging,
    html: wrapAuthEmail(spec, false),
    htmlStaging: wrapAuthEmail(spec, true),
  }));
}
