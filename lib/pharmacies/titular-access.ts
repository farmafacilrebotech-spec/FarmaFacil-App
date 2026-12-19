/**
 * Titular del alta: nombre y email de acceso.
 * Viven en pharmacy_settings.extra para no mezclarlos con el email
 * público (pharmacies.email) ni con el de facturación.
 */

export const TITULAR_FULL_NAME_KEY = 'titular_full_name';
export const TITULAR_ACCESS_EMAIL_KEY = 'titular_access_email';

export type TitularAccess = {
  fullName: string;
  accessEmail: string;
};

function extraObject(extra: unknown): Record<string, unknown> {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return {};
  return { ...(extra as Record<string, unknown>) };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function titularFromExtra(extra: unknown): TitularAccess {
  const obj = extraObject(extra);
  return {
    fullName: text(obj[TITULAR_FULL_NAME_KEY]),
    accessEmail: text(obj[TITULAR_ACCESS_EMAIL_KEY]),
  };
}

export function mergeTitularExtra(
  extra: unknown,
  titular: { fullName?: string | null; accessEmail?: string | null }
): Record<string, unknown> {
  const next = extraObject(extra);
  if (titular.fullName !== undefined) {
    const name = text(titular.fullName);
    if (name) next[TITULAR_FULL_NAME_KEY] = name;
    else delete next[TITULAR_FULL_NAME_KEY];
  }
  if (titular.accessEmail !== undefined) {
    const email = text(titular.accessEmail);
    if (email) next[TITULAR_ACCESS_EMAIL_KEY] = email;
    else delete next[TITULAR_ACCESS_EMAIL_KEY];
  }
  return next;
}
