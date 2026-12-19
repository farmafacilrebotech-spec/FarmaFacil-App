import {
  normalizeHeader,
  type ColumnMapping,
} from '../import/spreadsheet.ts';

export const IMPORT_COLUMN_PROFILES_KEY = 'import_column_profiles';

export type ImportColumnProfile = {
  /** Cabeceras normalizadas, en el orden del archivo. */
  headers: string[];
  /** Campo FarmaFácil → texto normalizado de la columna. */
  columns: Record<string, string | null>;
};

export function headerSignature(headers: readonly string[]): string {
  return headers.map((header) => normalizeHeader(header)).join('\n');
}

export function profileFromMapping(
  headers: readonly string[],
  mapping: ColumnMapping
): ImportColumnProfile {
  const columns: Record<string, string | null> = {};
  for (const [field, index] of Object.entries(mapping)) {
    if (index == null || index < 0 || index >= headers.length) {
      columns[field] = null;
      continue;
    }
    columns[field] = normalizeHeader(headers[index] ?? '');
  }
  return {
    headers: headers.map((header) => normalizeHeader(header)),
    columns,
  };
}

export function mappingFromProfile(
  headers: readonly string[],
  profile: ImportColumnProfile
): ColumnMapping | null {
  if (headerSignature(headers) !== headerSignature(profile.headers)) return null;
  const normalized = headers.map((header) => normalizeHeader(header));
  const mapping: ColumnMapping = {};
  for (const [field, header] of Object.entries(profile.columns)) {
    if (!header) {
      mapping[field] = null;
      continue;
    }
    const index = normalized.indexOf(header);
    mapping[field] = index >= 0 ? index : null;
  }
  return mapping;
}

export function readColumnProfiles(extra: unknown): ImportColumnProfile[] {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return [];
  const raw = (extra as Record<string, unknown>)[IMPORT_COLUMN_PROFILES_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const record = item as { headers?: unknown; columns?: unknown };
    if (!Array.isArray(record.headers) || !record.columns || typeof record.columns !== 'object') {
      return [];
    }
    const columns: Record<string, string | null> = {};
    for (const [field, value] of Object.entries(record.columns)) {
      columns[field] = typeof value === 'string' && value.trim() ? value : null;
    }
    return [
      {
        headers: record.headers.map((header) => String(header)),
        columns,
      },
    ];
  });
}

export function upsertColumnProfile(
  extra: unknown,
  profile: ImportColumnProfile
): Record<string, unknown> {
  const base =
    extra && typeof extra === 'object' && !Array.isArray(extra)
      ? { ...(extra as Record<string, unknown>) }
      : {};
  const current = readColumnProfiles(base).filter(
    (item) => headerSignature(item.headers) !== headerSignature(profile.headers)
  );
  base[IMPORT_COLUMN_PROFILES_KEY] = [profile, ...current].slice(0, 20);
  return base;
}

export function loadLocalColumnProfiles(
  pharmacyId: string
): ImportColumnProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(
      `ff.import.columns.${pharmacyId}`
    );
    if (!raw) return [];
    return readColumnProfiles({
      [IMPORT_COLUMN_PROFILES_KEY]: JSON.parse(raw),
    });
  } catch {
    return [];
  }
}

export function saveLocalColumnProfile(
  pharmacyId: string,
  profile: ImportColumnProfile
): void {
  if (typeof window === 'undefined') return;
  const next = upsertColumnProfile(
    { [IMPORT_COLUMN_PROFILES_KEY]: loadLocalColumnProfiles(pharmacyId) },
    profile
  );
  window.localStorage.setItem(
    `ff.import.columns.${pharmacyId}`,
    JSON.stringify(next[IMPORT_COLUMN_PROFILES_KEY] ?? [])
  );
}

export function matchingColumnProfile(
  headers: readonly string[],
  profiles: readonly ImportColumnProfile[]
): ImportColumnProfile | null {
  const signature = headerSignature(headers);
  return (
    profiles.find((profile) => headerSignature(profile.headers) === signature) ??
    null
  );
}

/** El precio de coste no es el PVP. */
export function headerLooksLikeCostPrice(header: string): boolean {
  const text = normalizeHeader(header);
  return /\bcoste\b|\bcompra\b|\bpvl\b|\bneto\b|\bprecio mayor\b/.test(text);
}

/**
 * Se puede seguir sin preguntar el mapeo cuando el nombre está reconocido
 * y el PVP no ha caído en una columna de coste.
 */
export function columnMappingIsConfident(
  headers: readonly string[],
  mapping: ColumnMapping
): boolean {
  if (mapping.name == null) return false;
  const priceIndex = mapping.price;
  if (
    priceIndex != null &&
    headerLooksLikeCostPrice(headers[priceIndex] ?? '')
  ) {
    return false;
  }
  const costWithoutPublicPrice = headers.some(
    (header, index) => headerLooksLikeCostPrice(header) && index !== priceIndex
  );
  if (costWithoutPublicPrice && priceIndex == null) return false;
  return true;
}
