import { looksLikeNationalCode, normalizeIdentifier } from '../../pharmacies/product-import-validate.ts';
import { gtinCheckDigitOk, neutralizeCell, normalizeCommercialName } from '../universal-import.ts';
import { keepIdentifierText, neutralizeDocumentText } from './untrusted.ts';
import type { ExtractField, ExtractionMethod, FieldFact, OriginKind } from './types.ts';

const IGNORED_COMMERCIAL_HEADERS = /^(precio|pvp|pvl|puc|descuento|dto|stock|existencias|iva|base imponible|tarifa|condiciones|precio compra|precio de compra|precio farmacia|pvp farmacia|pvp propio|pv farmacia|pv farmacia sin iva ni re)$/i;
const RECOMMENDED_PRICE_HEADERS = /^(pvpr|pvp recomendado|precio recomendado|pvp fabricante|precio recomendado fabricante|recommended price)$/i;

export function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
}

export function isRecommendedPriceHeader(header: string): boolean {
  const normalized = normalizeHeader(header);
  return RECOMMENDED_PRICE_HEADERS.test(normalized) || /^pvpr\b/.test(normalized);
}

export function isIgnoredCommercialHeader(header: string): boolean {
  const normalized = normalizeHeader(header);
  if (isRecommendedPriceHeader(normalized)) return false;
  if (IGNORED_COMMERCIAL_HEADERS.test(normalized)) return true;
  return /\b(pvp propio|pv farmacia|precio de compra|precio compra|precio farmacia|sin iva)\b/.test(normalized)
    || normalized === 'iva'
    || normalized.startsWith('iva ');
}

export function parseRecommendedPrice(raw: string | null | undefined): string | null {
  const text = String(raw ?? '').replace(/\s/g, '').replace('€', '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || value > 100000) return null;
  return value.toFixed(2);
}

export function fact(
  field: ExtractField,
  original: string | null,
  proposed: string | null,
  method: ExtractionMethod,
  origin: OriginKind,
  confidence: number,
  locator: string
): FieldFact {
  return { field, original, proposed, method, origin, confidence, locator };
}

export function literalIdentifier(
  field: 'cn' | 'ean',
  raw: string | null | undefined,
  method: ExtractionMethod,
  locator: string
): FieldFact | null {
  const kept = keepIdentifierText(normalizeIdentifier(raw) ?? raw ?? null);
  if (!kept) return null;
  const valid = field === 'cn' ? looksLikeNationalCode(kept) || /^\d{6}$/.test(kept) : gtinCheckDigitOk(kept);
  return fact(field, kept, kept, method, 'literal', valid ? 0.99 : 0.2, locator);
}

export function literalText(
  field: ExtractField,
  raw: string | null | undefined,
  method: ExtractionMethod,
  locator: string,
  confidence = 0.9
): FieldFact | null {
  const cleaned = neutralizeDocumentText(neutralizeCell(raw ?? '').text);
  if (cleaned.unsafe || !cleaned.text) return null;
  return fact(field, cleaned.text, cleaned.text, method, 'literal', confidence, locator);
}

export function normalizedName(original: string, method: ExtractionMethod, locator: string): FieldFact {
  const proposed = original.replace(/\s+/g, ' ').trim();
  return fact('nameNormalized', original, proposed, method, 'normalized', 0.85, locator);
}

export function fieldValue(fields: FieldFact[], name: ExtractField): string | null {
  for (let index = fields.length - 1; index >= 0; index -= 1) {
    if (fields[index].field === name) return fields[index].proposed ?? null;
  }
  return null;
}

export function namesClose(a: string, b: string): boolean {
  const left = normalizeCommercialName(a);
  const right = normalizeCommercialName(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

const CN_RE = /\b(\d{6})\b/g;
const EAN_RE = /\b(\d{8}|\d{12,14})\b/g;

export function findIdentifiersInText(text: string): { cns: string[]; eans: string[] } {
  const cns = [...text.matchAll(CN_RE)].map((match) => match[1]);
  const eans = [...text.matchAll(EAN_RE)]
    .map((match) => match[1])
    .filter((value) => gtinCheckDigitOk(value));
  return { cns: unique(cns), eans: unique(eans) };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function isMedicineHint(text: string): boolean {
  return /\b(medicamento|comprimidos recubiertos|principio activo|prospecto|aemps|efg)\b/i.test(text);
}
