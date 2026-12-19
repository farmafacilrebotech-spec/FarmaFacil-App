/**
 * Nombre visible de las invitaciones de farmacia.
 * La dirección se toma de EMAIL_FROM; no se cambia la variable ni el SMTP.
 */

export const PHARMACY_INVITE_FROM_NAME = 'FarmaFácil | Invitación';

export function pharmacyInviteFromHeader(
  emailFrom: string | null | undefined
): string | null {
  const raw = emailFrom?.trim() ?? '';
  if (!raw) return null;
  const angled = raw.match(/<([^<>]+)>/);
  const address = (angled?.[1] ?? raw).trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) return null;
  return `${PHARMACY_INVITE_FROM_NAME} <${address}>`;
}
