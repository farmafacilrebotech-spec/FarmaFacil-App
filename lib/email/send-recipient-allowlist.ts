/**
 * Allowlist de destinatarios solo para STAGING.
 *
 * Si `FF_CORPORATE_EMAIL_TEST_RECIPIENTS` está definido (CSV de emails),
 * en STAGING To / CC / CCO deben estar en esa lista (o ser un alias + de
 * Gmail del mismo buzón). En producción la variable no limita ningún circuito:
 * invitaciones, recuperación, presupuestos, contratos, comercial, demos,
 * pilotos ni el compositor manual.
 */

import { isStagingEmailProtectionActive } from './send-config.ts';

/** La lista de prueba solo cierra envíos cuando el entorno es STAGING. */
export function isTestRecipientAllowlistEnforced(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return isStagingEmailProtectionActive(env);
}

export function parseCorporateEmailTestRecipients(
  env: NodeJS.ProcessEnv = process.env
): string[] | null {
  const raw = (env.FF_CORPORATE_EMAIL_TEST_RECIPIENTS ?? '').trim();
  if (!raw) return null;
  const list = raw
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length ? Array.from(new Set(list)) : null;
}

/** Normaliza Gmail/Googlemail quitando el tramo +alias. */
export function gmailBaseAddress(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf('@');
  if (at < 1) return e;
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') return e;
  const plus = local.indexOf('+');
  const baseLocal = plus >= 0 ? local.slice(0, plus) : local;
  return `${baseLocal.replace(/\./g, '')}@${domain === 'googlemail.com' ? 'gmail.com' : domain}`;
}

function allowlistMatches(candidate: string, allowed: string): boolean {
  const c = candidate.trim().toLowerCase();
  const a = allowed.trim().toLowerCase();
  if (c === a) return true;
  // Alias Gmail del mismo buzón base autorizado.
  if (gmailBaseAddress(c) === gmailBaseAddress(a)) return true;
  return false;
}

export function assertCorporateEmailRecipientsAllowed(
  emails: string[],
  env: NodeJS.ProcessEnv = process.env
): { ok: true } | { ok: false; error: string } {
  if (!isTestRecipientAllowlistEnforced(env)) return { ok: true };

  const allow = parseCorporateEmailTestRecipients(env);
  if (!allow) return { ok: true };

  const normalized = emails
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const blocked = normalized.filter(
    (e) => !allow.some((a) => allowlistMatches(e, a))
  );
  if (blocked.length === 0) return { ok: true };

  return {
    ok: false,
    error:
      'Envío restringido a destinatarios de prueba autorizados. ' +
      `No permitido: ${blocked.join(', ')}.`,
  };
}

/**
 * Mensaje si STAGING intenta un envío real sin lista de prueba.
 * En producción es null: no hace falta la variable para enviar.
 */
export function missingTestRecipientAllowlistMessage(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  if (!isTestRecipientAllowlistEnforced(env)) return null;
  const allow = parseCorporateEmailTestRecipients(env);
  if (allow?.length) return null;
  return 'Envío real bloqueado: define FF_CORPORATE_EMAIL_TEST_RECIPIENTS (allowlist).';
}

/** Invitaciones de farmacia: misma regla que el resto de circuitos. */
export function assertPharmacyInviteRecipientAllowed(
  email: string,
  env: NodeJS.ProcessEnv = process.env
): { ok: true } | { ok: false; error: string } {
  return assertCorporateEmailRecipientsAllowed([email], env);
}
