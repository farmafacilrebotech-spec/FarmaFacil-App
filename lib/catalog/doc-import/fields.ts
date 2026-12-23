import { looksLikeNationalCode, normalizeIdentifier } from '../../pharmacies/product-import-validate.ts';
import { gtinCheckDigitOk, neutralizeCell, normalizeCommercialName } from '../universal-import.ts';
import { keepIdentifierText, neutralizeDocumentText } from './untrusted.ts';
import type { ExtractField, ExtractionMethod, FieldFact, OriginKind } from './types.ts';

const PRICE_HEADERS = /^(precio|pvp|pvl|descuento|dto|stock|existencias|iva|tarifa|condiciones)$/i;

export function isIgnoredCommercialHeader(header: string): boolean {
  return PRICE_HEADERS.test(header.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim());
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
  return fields.find((item) => item.field === name)?.proposed ?? null;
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
