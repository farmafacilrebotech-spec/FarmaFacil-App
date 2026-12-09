/**
 * Presentación humana del historial de facturación (sin IBAN completo).
 */

import { maskIban } from '../issuer/platform-issuer.ts';
import type { PharmacyBillingAuditEntry } from './billing-profile.ts';

export type BillingAuditActor = {
  id: string;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  roleLabel: string | null;
};

export type BillingFieldChange = {
  field: string;
  label: string;
  before: string;
  after: string;
};

export type EnrichedBillingAuditEntry = PharmacyBillingAuditEntry & {
  kind: 'owner_request' | 'applied';
  actorDisplayName: string;
  actorEmail: string | null;
  actorRole: string | null;
  actorIdShort: string | null;
  changes: BillingFieldChange[];
};

const FIELD_LABELS: Record<string, string> = {
  commercial_name: 'Nombre comercial',
  legal_name: 'Razón social',
  tax_id: 'NIF / CIF',
  holder_type: 'Tipo de titular',
  representative_name: 'Representante',
  representative_nif: 'NIF representante',
  representative_title: 'Cargo representante',
  establishment_address_line: 'Dirección establecimiento',
  establishment_postal_code: 'CP establecimiento',
  establishment_city: 'Ciudad establecimiento',
  establishment_province: 'Provincia establecimiento',
  establishment_country: 'País establecimiento',
  fiscal_same_as_establishment: 'Fiscal = establecimiento',
  fiscal_address_line: 'Domicilio fiscal',
  fiscal_postal_code: 'CP fiscal',
  fiscal_city: 'Ciudad fiscal',
  fiscal_province: 'Provincia fiscal',
  fiscal_country: 'País fiscal',
  billing_same_as_fiscal: 'Facturación = fiscal',
  billing_address_line: 'Dirección facturación',
  billing_postal_code: 'CP facturación',
  billing_city: 'Ciudad facturación',
  billing_province: 'Provincia facturación',
  billing_country: 'País facturación',
  admin_contact_name: 'Contacto administración',
  admin_phone: 'Tel. administración',
  admin_email: 'Email administración',
  billing_email: 'Email facturación',
  bank_holder: 'Titular cuenta',
  bank_iban: 'IBAN',
  bank_entity: 'Entidad',
  bank_bic: 'BIC',
  payment_method: 'Forma de pago',
  billing_periodicity: 'Periodicidad',
  mandate_reference: 'Ref. mandato',
  mandate_status: 'Estado domiciliación',
  bank_data_effective_at: 'Vigencia datos bancarios',
  notes: 'Notas',
  pending: 'Solicitud pendiente',
  requested: 'Datos solicitados',
};

const SENSITIVE_KEYS = new Set(['bank_iban']);

function displayValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '—';
    }
  }
  const s = String(value);
  if (SENSITIVE_KEYS.has(field) || /iban/i.test(field)) {
    return maskIban(s) ?? '••••';
  }
  return s;
}

function actorLabel(actor: BillingAuditActor | null | undefined): string {
  if (!actor) return 'Usuario desconocido';
  const composed = [actor.firstName, actor.lastName]
    .map((x) => (x ?? '').trim())
    .filter(Boolean)
    .join(' ');
  const name = (actor.fullName ?? '').trim() || composed;
  if (name) return name;
  if (actor.email?.trim()) return actor.email.trim();
  return `Usuario ${actor.id.slice(0, 8)}`;
}

export function diffBillingRows(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
): BillingFieldChange[] {
  const keys = Array.from(
    new Set([
      ...Object.keys(before ?? {}),
      ...Object.keys(after ?? {}),
    ])
  );
  const skip = new Set([
    'id',
    'pharmacy_id',
    'created_at',
    'updated_at',
    'created_by',
    'updated_by',
    'profile_id',
  ]);
  const changes: BillingFieldChange[] = [];
  for (const key of keys) {
    if (skip.has(key)) continue;
    const b = before?.[key];
    const a = after?.[key];
    const bs = displayValue(key, b);
    const as = displayValue(key, a);
    if (bs === as) continue;
    changes.push({
      field: key,
      label: FIELD_LABELS[key] ?? key,
      before: bs,
      after: as,
    });
  }
  return changes;
}

export function enrichBillingAuditEntry(
  entry: PharmacyBillingAuditEntry,
  actors: Map<string, BillingAuditActor>
): EnrichedBillingAuditEntry {
  const actor = entry.changedBy ? actors.get(entry.changedBy) : null;
  const isRequest = (entry.reason ?? '').startsWith('solicitud_propietario');
  return {
    ...entry,
    kind: isRequest ? 'owner_request' : 'applied',
    actorDisplayName: actorLabel(actor),
    actorEmail: actor?.email ?? null,
    actorRole: actor?.roleLabel ?? null,
    actorIdShort: entry.changedBy ? entry.changedBy.slice(0, 8) : null,
    changes: diffBillingRows(entry.beforeRow, entry.afterRow),
  };
}

export function formatAuditDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Madrid',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
