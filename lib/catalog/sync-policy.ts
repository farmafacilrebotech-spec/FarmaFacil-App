export type SyncJobKind = 'incremental' | 'supply' | 'reconcile';

export type AlertKind =
  | 'medicine_created'
  | 'presentation_created'
  | 'suspended'
  | 'revoked'
  | 'prescription_changed'
  | 'commercialization_changed'
  | 'leaflet_changed'
  | 'technical_sheet_changed'
  | 'safety_note'
  | 'safety_material'
  | 'photo_changed'
  | 'classification_inconsistency'
  | 'registry_withdrawal';

export type CatalogFact = {
  present: boolean;
  authorizationStatus: string | null;
  commercializationStatus: string | null;
  regulatoryClass: string | null;
  leafletUrl: string | null;
  technicalSheetUrl: string | null;
  photoUrls: string[];
  documentsKnown: boolean;
  photosKnown: boolean;
};

export type ConnectorPlan = {
  code: string;
  status: 'active' | 'not_connected';
};

/** El núcleo conoce los conectores por código. Solo CIMA está activo. */
export const SYNC_CONNECTORS: readonly ConnectorPlan[] = [
  { code: 'cima', status: 'active' },
  { code: 'medipim', status: 'not_connected' },
  { code: 'pharmadb', status: 'not_connected' },
  { code: 'bot_plus', status: 'not_connected' },
  { code: 'aecoc', status: 'not_connected' },
  { code: 'excel', status: 'not_connected' },
  { code: 'laboratory', status: 'not_connected' },
  { code: 'distributor', status: 'not_connected' },
  { code: 'fedefarma', status: 'not_connected' },
  { code: 'pharmacy_software', status: 'not_connected' },
];

export function connectorStatus(code: string): ConnectorPlan['status'] | 'unknown' {
  return SYNC_CONNECTORS.find((item) => item.code === code)?.status ?? 'unknown';
}

function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetween(earlier: string, later: string): number {
  const start = Date.parse(`${earlier}T00:00:00Z`);
  const end = Date.parse(`${later}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

export function planIncremental(input: {
  syncedThrough: string | null;
  today: string;
  overlapDays: number;
  maxDays: number;
}): { queryDate: string } | { error: 'window_too_large' } {
  if (!input.syncedThrough) return { queryDate: input.today };
  const gap = daysBetween(input.syncedThrough, input.today);
  if (gap > input.maxDays) return { error: 'window_too_large' };
  const queryDate = addDays(input.syncedThrough, 1 - input.overlapDays);
  return { queryDate: queryDate > input.today ? input.today : queryDate };
}

export function canStart(openStatus: string | null, resume: boolean): 'start' | 'resume' | 'blocked' {
  if (openStatus === 'running') return 'blocked';
  if (openStatus === 'interrupted') return resume ? 'resume' : 'blocked';
  return 'start';
}

export function canRetry(attempts: number, maxAttempts: number): boolean {
  return attempts < maxAttempts;
}

export function dedupKey(input: { externalKey: string; changeType: string; observedAt: string | null; changes: string[] }): string {
  const changes = [...input.changes].filter(Boolean).sort().join(',');
  return `${input.externalKey}|${input.changeType}|${input.observedAt ?? ''}|${changes}`;
}

export function alertsFromDiff(
  entity: 'medicine' | 'presentation',
  before: CatalogFact | null,
  after: CatalogFact,
  extras: { safetyMaterial?: boolean; safetyNote?: boolean; contradiction?: boolean; withdrawal?: boolean } = {},
): AlertKind[] {
  const alerts: AlertKind[] = [];
  const prior = before?.present ? before : null;
  if (!prior && after.present) alerts.push(entity === 'medicine' ? 'medicine_created' : 'presentation_created');
  if (extras.withdrawal) alerts.push('registry_withdrawal');
  if (prior && after.authorizationStatus === 'suspended' && prior.authorizationStatus !== 'suspended') alerts.push('suspended');
  if (prior && after.authorizationStatus === 'revoked' && prior.authorizationStatus !== 'revoked') alerts.push('revoked');
  if (
    prior &&
    prior.regulatoryClass &&
    after.regulatoryClass &&
    prior.regulatoryClass !== 'UNKNOWN' &&
    after.regulatoryClass !== 'UNKNOWN' &&
    prior.regulatoryClass !== after.regulatoryClass
  ) {
    alerts.push('prescription_changed');
  }
  if (
    prior &&
    prior.commercializationStatus &&
    after.commercializationStatus &&
    prior.commercializationStatus !== after.commercializationStatus
  ) {
    alerts.push('commercialization_changed');
  }
  if (
    prior?.documentsKnown &&
    after.documentsKnown &&
    prior.leafletUrl !== after.leafletUrl &&
    (prior.leafletUrl || after.leafletUrl)
  ) {
    alerts.push('leaflet_changed');
  }
  if (
    prior?.documentsKnown &&
    after.documentsKnown &&
    prior.technicalSheetUrl !== after.technicalSheetUrl &&
    (prior.technicalSheetUrl || after.technicalSheetUrl)
  ) {
    alerts.push('technical_sheet_changed');
  }
  if (extras.safetyNote) alerts.push('safety_note');
  if (extras.safetyMaterial) alerts.push('safety_material');
  if (
    prior?.photosKnown &&
    after.photosKnown &&
    [...prior.photoUrls].sort().join('|') !== [...after.photoUrls].sort().join('|')
  ) {
    alerts.push('photo_changed');
  }
  if (extras.contradiction || (prior?.regulatoryClass && prior.regulatoryClass !== 'UNKNOWN' && after.regulatoryClass === 'UNKNOWN')) {
    alerts.push('classification_inconsistency');
  }
  return [...new Set(alerts)];
}

export function supplyClosure(input: { consistent: boolean; seen: string[]; active: string[] }): { close: string[]; held: boolean } {
  if (!input.consistent) return { close: [], held: true };
  const seen = new Set(input.seen);
  return { close: input.active.filter((cn) => !seen.has(cn)), held: false };
}

export type PresenceDecision = 'present' | 'absent_pending' | 'withdrawn' | 'unchanged_due_to_error';

export function presenceDecision(input: {
  paginationConsistent: boolean;
  seenInList: boolean;
  confirmedWithdrawal: boolean;
}): PresenceDecision {
  if (!input.paginationConsistent) return 'unchanged_due_to_error';
  if (input.confirmedWithdrawal) return 'withdrawn';
  if (input.seenInList) return 'present';
  return 'absent_pending';
}

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number };

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour'), minute: read('minute') };
}

export function utcForLocal(isoDate: string, time: string, timeZone: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  let utc = Date.UTC(year, month - 1, day, hour, minute);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const zoned = zonedParts(new Date(utc), timeZone);
    const wanted = Date.UTC(year, month - 1, day, hour, minute);
    const got = Date.UTC(zoned.year, zoned.month - 1, zoned.day, zoned.hour, zoned.minute);
    if (wanted === got) break;
    utc += wanted - got;
  }
  return new Date(utc).toISOString();
}

export function madridToday(now: Date): string {
  const parts = zonedParts(now, 'Europe/Madrid');
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function nextLocalInstant(now: Date, localTime: string, weekdays: number[] | null, timeZone = 'Europe/Madrid'): string {
  const start = madridDate(now, timeZone);
  for (let offset = 0; offset < 8; offset += 1) {
    const [year, month, day] = start.split('-').map(Number);
    const cursor = new Date(Date.UTC(year, month - 1, day + offset));
    const iso = cursor.toISOString().slice(0, 10);
    const weekday = cursor.getUTCDay();
    if (weekdays && !weekdays.includes(weekday)) continue;
    const instant = utcForLocal(iso, localTime, timeZone);
    if (Date.parse(instant) > now.getTime()) return instant;
  }
  throw new Error('next_run_not_found');
}

function madridDate(now: Date, timeZone: string): string {
  const parts = zonedParts(now, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function syncBoard(
  now: Date,
  schedules: Array<{
    source_code: string;
    job_kind: SyncJobKind;
    timezone: string;
    local_times: string[];
    weekdays: number[] | null;
    enabled: boolean;
  }>,
): Array<{ source: string; job: SyncJobKind; enabled: boolean; nextAt: string }> {
  return schedules.flatMap((schedule) =>
    schedule.local_times.map((time) => ({
      source: schedule.source_code,
      job: schedule.job_kind,
      enabled: schedule.enabled,
      nextAt: nextLocalInstant(now, time, schedule.weekdays, schedule.timezone),
    })),
  );
}

export function statsAreConsistent(input: {
  databaseBytes: number;
  catalogBytes: number;
  payloadCount: number;
  duplicatePayloads: number;
  photosAuthorizedForPublication: number;
}): string | null {
  if (input.duplicatePayloads !== 0) return 'duplicate_payloads';
  if (input.catalogBytes > input.databaseBytes) return 'catalog_larger_than_database';
  if (input.payloadCount > 500_000) return 'payload_count_implausible';
  if (input.photosAuthorizedForPublication !== 0) return 'publication_photos_open';
  return null;
}

export function estimateAnnualBytes(input: {
  substantiveChangesPerDay: number;
  matinfEventsPerDay: number;
  avgMedicinePayloadBytes: number;
  avgEventBytes: number;
  weeklyUnchangedPayloads: number;
  avgPresentationPayloadBytes: number;
}): { incrementalOnly: number; weeklyWithDedup: number; weeklyWithoutDedup: number } {
  const incrementalOnly =
    input.substantiveChangesPerDay * 365 * input.avgMedicinePayloadBytes +
    input.matinfEventsPerDay * 365 * input.avgEventBytes;
  return {
    incrementalOnly,
    weeklyWithDedup: incrementalOnly,
    weeklyWithoutDedup: incrementalOnly + input.weeklyUnchangedPayloads * input.avgPresentationPayloadBytes * 52,
  };
}
