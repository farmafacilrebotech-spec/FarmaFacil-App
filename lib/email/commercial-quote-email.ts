/**
 * Cuerpo breve del email de envío de presupuesto comercial.
 * No reproduce el presupuesto completo; el PDF va adjunto.
 */

import {
  FF_EMAIL_CHROME,
  FF_EMAIL_FONT,
  ffEmailFooterHtml,
  ffEmailHeaderHtml,
} from './corporate-templates.ts';

/** Remitente visible del presupuesto. La dirección no cambia. */
export const COMMERCIAL_QUOTE_EMAIL_FROM =
  'FarmaFácil | Presupuesto <contacto@farmafacil.solutions>';

/** Logo circular oficial. */
export const COMMERCIAL_QUOTE_EMAIL_LOGO_URL = FF_EMAIL_CHROME.logoUrl;

/** Vigencia en correo: siempre DD/MM/AAAA. */
export function formatCommercialQuoteEmailDate(
  iso: string | null | undefined
): string {
  if (!iso) return '—';
  const trimmed = iso.trim();
  const d = new Date(trimmed.length === 10 ? `${trimmed}T12:00:00Z` : trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

export function buildCommercialQuoteEmailBodies(input: {
  referenceCode: string;
  contactName: string;
  clientName: string;
  validUntil: string | null;
}): { subject: string; html: string; text: string } {
  const ref = input.referenceCode.trim();
  const name = input.contactName?.trim() || 'hola';
  const client = input.clientName?.trim() || 'tu farmacia';
  const vigencia = formatCommercialQuoteEmailDate(input.validUntil);
  const subject = `Presupuesto FarmaFácil ${ref} · ${client}`;

  const text = [
    `Hola ${name},`,
    '',
    `Te enviamos el presupuesto ${ref} para ${client}.`,
    'El detalle económico completo está en el PDF adjunto.',
    `Vigencia hasta: ${vigencia}.`,
    '',
    'La aceptación de este presupuesto no firma contrato, no activa piloto ni genera cobros.',
    '',
    'Un saludo,',
    'Equipo FarmaFácil',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:${FF_EMAIL_FONT};color:#111827">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
          ${ffEmailHeaderHtml()}
          <tr>
            <td style="padding:28px 28px 8px;font-size:15px;line-height:1.55;color:#111827">
              <p style="margin:0 0 12px">Hola ${escapeHtml(name)},</p>
              <p style="margin:0 0 12px">
                Te enviamos el presupuesto <strong>${escapeHtml(ref)}</strong>
                para <strong>${escapeHtml(client)}</strong>.
              </p>
              <p style="margin:0 0 12px">
                El detalle económico completo está en el <strong>PDF adjunto</strong>.
              </p>
              <p style="margin:0 0 12px;color:#6b7280;font-size:13px">
                Vigencia hasta: ${escapeHtml(vigencia)}.
              </p>
              <p style="margin:0 0 8px;color:#6b7280;font-size:12px">
                La aceptación no firma contrato, no activa piloto ni genera cobros.
              </p>
              <p style="margin:16px 0 0">Equipo FarmaFácil</p>
            </td>
          </tr>
          ${ffEmailFooterHtml()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
