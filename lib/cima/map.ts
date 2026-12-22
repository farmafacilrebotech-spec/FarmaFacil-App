import { createHash } from 'node:crypto';

import { classFromReceta } from '../catalog/commercial-identity.ts';

export type CimaPhoto = {
  kind: 'materialas' | 'formafarmac' | 'other';
  url: string;
  updatedAt: string | null;
};

export type CimaApplyItem = {
  kind: 'medicine' | 'presentation' | 'supply' | 'note';
  cn: string | null;
  nregistro: string | null;
  presentationName: string | null;
  medicineName: string | null;
  laboratory: string | null;
  activeIngredients: string | null;
  dose: string | null;
  pharmaceuticalForm: string | null;
  routes: string | null;
  atcCode: string | null;
  atcName: string | null;
  prescriptionText: string | null;
  receta: boolean | null;
  regulatoryClass: 'PARAPHARMACY' | 'OTC' | 'PRESCRIPTION' | 'UNKNOWN' | 'SNS_ACCESSORY' | null;
  authorizationStatus: 'unknown' | 'authorized' | 'suspended' | 'revoked' | 'not_authorized';
  authorizationAt: string | null;
  suspensionAt: string | null;
  revocationAt: string | null;
  commercializationStatus: 'unknown' | 'commercialized' | 'not_commercialized' | 'suspended' | 'revoked';
  leafletUrl: string | null;
  leafletUpdatedAt: string | null;
  technicalSheetUrl: string | null;
  technicalSheetUpdatedAt: string | null;
  photos: CimaPhoto[];
  rejectedPhotos: Array<{ url: string; reason: string }>;
  supplyFlag: boolean | null;
  supplyActive: boolean | null;
  supplyNote: string | null;
  supplyStartedOn: string | null;
  supplyExpectedEndOn: string | null;
  alertType: string | null;
  alertSummary: string | null;
  alertUrl: string | null;
  alertObservedAt: string | null;
  hasSafetyNotes: boolean | null;
  contradiction: string | null;
  contentHash: string;
  raw: unknown;
};

export type MapResult =
  | { ok: true; item: CimaApplyItem }
  | { ok: false; reason: string; key: string | null };

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function flag(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  return null;
}

export function epochMsToIso(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) return null;
  const milliseconds = Math.abs(value) < 1e11 ? value * 1000 : value;
  const date = new Date(milliseconds);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  // PostgreSQL no acepta el año negativo que produce Date.toISOString.
  // El estado regulatorio se conserva; la fecha cruda queda en el payload.
  if (year < 1 || year > 9999) return null;
  return date.toISOString();
}

export function epochMsToMadridDate(value: unknown): string | null {
  const iso = epochMsToIso(value);
  if (!iso) return null;
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
  return formatted;
}

export function normalizeCn(value: unknown): { cn: string } | { error: string } {
  if (typeof value !== 'string') return { error: 'cn_required' };
  const cn = value.trim();
  if (!/^[0-9]{6,7}$/.test(cn)) return { error: 'cn_invalid' };
  return { cn };
}

export function normalizeNregistro(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const nregistro = value.trim();
  if (!nregistro || nregistro.length > 32) return null;
  return nregistro;
}

export function photoBelongsToRegistration(url: string, nregistro: string): boolean {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    return parts.some(
      (part) => part === nregistro || part.startsWith(`${nregistro}_`) || part.startsWith(`${nregistro}.`),
    );
  } catch {
    return false;
  }
}

export function mapAuthorization(estado: unknown): {
  status: CimaApplyItem['authorizationStatus'];
  authorizationAt: string | null;
  suspensionAt: string | null;
  revocationAt: string | null;
} {
  const record = isRecord(estado) ? estado : {};
  const authorizationAt = epochMsToIso(record.aut);
  const suspensionAt = epochMsToIso(record.susp);
  const revocationAt = epochMsToIso(record.rev);
  let status: CimaApplyItem['authorizationStatus'] = 'unknown';
  if (record.rev != null) status = 'revoked';
  else if (record.susp != null) status = 'suspended';
  else if (record.aut != null) status = 'authorized';
  return { status, authorizationAt, suspensionAt, revocationAt };
}

export function mapCommercialization(comerc: unknown): CimaApplyItem['commercializationStatus'] {
  if (comerc === true) return 'commercialized';
  if (comerc === false) return 'not_commercialized';
  return 'unknown';
}

function mostSpecificAtc(value: unknown): { code: string | null; name: string | null } {
  if (!Array.isArray(value)) return { code: null, name: null };
  let best: { nivel: number; code: string | null; name: string | null } | null = null;
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const nivel = typeof entry.nivel === 'number' ? entry.nivel : -1;
    const code = text(entry.codigo);
    if (!code) continue;
    if (!best || nivel >= best.nivel) best = { nivel, code, name: text(entry.nombre) };
  }
  return { code: best?.code ?? null, name: best?.name ?? null };
}

function activeIngredients(raw: JsonRecord): string | null {
  if (Array.isArray(raw.principiosActivos) && raw.principiosActivos.length > 0) {
    const parts: string[] = [];
    for (const entry of raw.principiosActivos) {
      if (!isRecord(entry)) continue;
      const name = text(entry.nombre);
      if (!name) continue;
      const quantity = text(entry.cantidad);
      const unit = text(entry.unidad);
      parts.push([name, quantity, unit].filter(Boolean).join(' '));
    }
    if (parts.length > 0) return parts.join('; ');
  }
  return text(raw.pactivos);
}

function formName(value: unknown): string | null {
  if (typeof value === 'string') return text(value);
  if (!isRecord(value)) return null;
  return text(value.nombre);
}

function routeNames(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const names: string[] = [];
  for (const entry of value) {
    const name = typeof entry === 'string' ? text(entry) : isRecord(entry) ? text(entry.nombre) : null;
    if (name) names.push(name);
  }
  return names.length > 0 ? names.join('; ') : null;
}

function documents(value: unknown): {
  leafletUrl: string | null;
  leafletUpdatedAt: string | null;
  technicalSheetUrl: string | null;
  technicalSheetUpdatedAt: string | null;
} {
  const found = {
    leafletUrl: null as string | null,
    leafletUpdatedAt: null as string | null,
    technicalSheetUrl: null as string | null,
    technicalSheetUpdatedAt: null as string | null,
  };
  if (!Array.isArray(value)) return found;
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const url = text(entry.url) ?? text(entry.urlHtml);
    const updatedAt = epochMsToIso(entry.fecha);
    if (entry.tipo === 1 && url && !found.technicalSheetUrl) {
      found.technicalSheetUrl = url;
      found.technicalSheetUpdatedAt = updatedAt;
    }
    if (entry.tipo === 2 && url && !found.leafletUrl) {
      found.leafletUrl = url;
      found.leafletUpdatedAt = updatedAt;
    }
  }
  return found;
}

function photosFor(value: unknown, nregistro: string | null): {
  photos: CimaPhoto[];
  rejectedPhotos: Array<{ url: string; reason: string }>;
} {
  const photos: CimaPhoto[] = [];
  const rejectedPhotos: Array<{ url: string; reason: string }> = [];
  if (!Array.isArray(value)) return { photos, rejectedPhotos };
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const url = text(entry.url);
    if (!url) continue;
    const tipo = text(entry.tipo);
    const kind = tipo === 'materialas' || tipo === 'formafarmac' ? tipo : 'other';
    if (!nregistro || !photoBelongsToRegistration(url, nregistro)) {
      rejectedPhotos.push({ url, reason: 'photo_registration_mismatch' });
      continue;
    }
    photos.push({ kind, url, updatedAt: epochMsToIso(entry.fecha) });
  }
  photos.sort((left, right) => left.url.localeCompare(right.url));
  rejectedPhotos.sort((left, right) => left.url.localeCompare(right.url));
  return { photos, rejectedPhotos };
}

function laboratoryName(raw: JsonRecord): string | null {
  return text(raw.labtitular) ?? text(raw.labcomercializador);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  const record = value as JsonRecord;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

function withHash(item: Omit<CimaApplyItem, 'contentHash' | 'raw'>, raw: unknown): CimaApplyItem {
  const contentHash = createHash('sha256').update(stableStringify(item)).digest('hex');
  return { ...item, contentHash, raw };
}

function blankItem(): Omit<CimaApplyItem, 'contentHash' | 'raw'> {
  return {
    kind: 'medicine',
    cn: null,
    nregistro: null,
    presentationName: null,
    medicineName: null,
    laboratory: null,
    activeIngredients: null,
    dose: null,
    pharmaceuticalForm: null,
    routes: null,
    atcCode: null,
    atcName: null,
    prescriptionText: null,
    receta: null,
    regulatoryClass: null,
    authorizationStatus: 'unknown',
    authorizationAt: null,
    suspensionAt: null,
    revocationAt: null,
    commercializationStatus: 'unknown',
    leafletUrl: null,
    leafletUpdatedAt: null,
    technicalSheetUrl: null,
    technicalSheetUpdatedAt: null,
    photos: [],
    rejectedPhotos: [],
    supplyFlag: null,
    supplyActive: null,
    supplyNote: null,
    supplyStartedOn: null,
    supplyExpectedEndOn: null,
    alertType: null,
    alertSummary: null,
    alertUrl: null,
    alertObservedAt: null,
    hasSafetyNotes: null,
    contradiction: null,
  };
}

function sharedFields(raw: JsonRecord, nregistro: string | null): Omit<CimaApplyItem, 'contentHash' | 'raw'> {
  const authorization = mapAuthorization(raw.estado);
  const atc = mostSpecificAtc(raw.atcs);
  const docs = documents(raw.docs);
  const photoSet = photosFor(raw.fotos, nregistro);
  const receta = flag(raw.receta);
  return {
    ...blankItem(),
    nregistro,
    medicineName: text(raw.nombre),
    laboratory: laboratoryName(raw),
    activeIngredients: activeIngredients(raw),
    dose: text(raw.dosis),
    pharmaceuticalForm: formName(raw.formaFarmaceutica) ?? formName(raw.formaFarmaceuticaSimplificada),
    routes: routeNames(raw.viasAdministracion),
    atcCode: atc.code,
    atcName: atc.name,
    prescriptionText: text(raw.cpresc),
    receta,
    regulatoryClass: classFromReceta(receta),
    authorizationStatus: authorization.status,
    authorizationAt: authorization.authorizationAt,
    suspensionAt: authorization.suspensionAt,
    revocationAt: authorization.revocationAt,
    commercializationStatus: mapCommercialization(raw.comerc),
    leafletUrl: docs.leafletUrl,
    leafletUpdatedAt: docs.leafletUpdatedAt,
    technicalSheetUrl: docs.technicalSheetUrl,
    technicalSheetUpdatedAt: docs.technicalSheetUpdatedAt,
    photos: photoSet.photos,
    rejectedPhotos: photoSet.rejectedPhotos,
    supplyFlag: flag(raw.psum),
    hasSafetyNotes: flag(raw.notas),
  };
}

export function mapMedicine(raw: unknown): MapResult {
  if (!isRecord(raw)) return { ok: false, reason: 'invalid_medicine', key: null };
  const nregistro = normalizeNregistro(raw.nregistro);
  if (!nregistro) return { ok: false, reason: 'nregistro_required', key: null };
  const item = withHash({ ...sharedFields(raw, nregistro), kind: 'medicine' }, raw);
  return { ok: true, item };
}

export function mapPresentation(raw: unknown, medicineReceta: boolean | null = null): MapResult {
  if (!isRecord(raw)) return { ok: false, reason: 'invalid_presentation', key: null };
  const cnResult = normalizeCn(raw.cn);
  if ('error' in cnResult) {
    return { ok: false, reason: cnResult.error, key: text(typeof raw.cn === 'string' ? raw.cn : null) };
  }
  const nregistro = normalizeNregistro(raw.nregistro);
  if (nregistro && cnResult.cn === nregistro) {
    return { ok: false, reason: 'cn_equals_nregistro', key: cnResult.cn };
  }
  const shared = sharedFields(raw, nregistro);
  let contradiction: string | null = null;
  let regulatoryClass = shared.regulatoryClass;
  if (shared.receta == null && medicineReceta != null) {
    regulatoryClass = classFromReceta(medicineReceta);
  } else if (shared.receta == null) {
    regulatoryClass = 'UNKNOWN';
  } else if (medicineReceta != null && medicineReceta !== shared.receta) {
    regulatoryClass = 'UNKNOWN';
    contradiction = 'receta';
  }
  const presentationName = text(raw.nombre);
  const item = withHash(
    {
      ...shared,
      kind: 'presentation',
      cn: cnResult.cn,
      presentationName,
      regulatoryClass,
      contradiction,
    },
    raw,
  );
  if (!presentationName && !shared.medicineName) {
    return { ok: false, reason: 'name_required', key: cnResult.cn };
  }
  return { ok: true, item };
}

export function mapSupply(raw: unknown): MapResult {
  if (!isRecord(raw)) return { ok: false, reason: 'invalid_supply', key: null };
  const cnResult = normalizeCn(raw.cn);
  if ('error' in cnResult) {
    return { ok: false, reason: cnResult.error, key: text(typeof raw.cn === 'string' ? raw.cn : null) };
  }
  const active = flag(raw.activo);
  if (active == null) return { ok: false, reason: 'supply_active_required', key: cnResult.cn };
  const problemCode =
    typeof raw.tipoProblemaSuministro === 'number' || typeof raw.tipoProblemaSuministro === 'string'
      ? `tipo ${String(raw.tipoProblemaSuministro)}`
      : null;
  const noteParts = [text(raw.observ), problemCode].filter(Boolean);
  const item = withHash(
    {
      ...blankItem(),
      kind: 'supply',
      cn: cnResult.cn,
      medicineName: text(raw.nombre),
      supplyActive: active,
      supplyNote: noteParts.length > 0 ? noteParts.join(' · ') : null,
      supplyStartedOn: epochMsToMadridDate(raw.fini),
      supplyExpectedEndOn: epochMsToMadridDate(raw.ffin),
    },
    raw,
  );
  return { ok: true, item };
}

export function mapNote(nregistroValue: unknown, raw: unknown): MapResult {
  const nregistro = normalizeNregistro(nregistroValue);
  if (!nregistro) return { ok: false, reason: 'nregistro_required', key: null };
  if (!isRecord(raw)) return { ok: false, reason: 'invalid_note', key: nregistro };
  const summary = text(raw.asunto) ?? text(raw.texto) ?? text(raw.descripcion) ?? text(raw.referencia);
  if (!summary) return { ok: false, reason: 'note_summary_required', key: nregistro };
  const item = withHash(
    {
      ...blankItem(),
      kind: 'note',
      nregistro,
      alertType: text(raw.tipo) ?? (raw.tipo != null ? String(raw.tipo) : 'note'),
      alertSummary: summary,
      alertUrl: text(raw.url),
      alertObservedAt: epochMsToIso(raw.fecha),
    },
    raw,
  );
  return { ok: true, item };
}

export function mapNotes(nregistroValue: unknown, body: unknown): MapResult[] {
  if (!Array.isArray(body)) return [];
  return body.map((entry) => mapNote(nregistroValue, entry));
}
