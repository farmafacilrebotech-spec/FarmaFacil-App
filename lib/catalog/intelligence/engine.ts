import { createHash } from 'node:crypto';

import { explainIdentity } from '../identity-contrast.ts';
import { CATALOG_PROMPT_VERSION, CATALOG_TAXONOMY_VERSION } from './instructions.ts';
import { externalCatalogDecision, SIMULATED_MODEL_NAME } from './model.ts';
import {
  classifyFamily,
  containsTerm,
  extractMeasure,
  extractPack,
  findAbbreviation,
  normalizeCommercialName,
} from './rules.ts';
import {
  blankProposal,
  proposal,
  structurallyValid,
  type CatalogProposal,
  type DictionaryEntry,
  type IntelligenceAttribute,
  type IntelligenceContext,
  type IntelligenceInput,
} from './schema.ts';

export type RowBucket = 'known' | 'rule' | 'needs_model' | 'conflict' | 'pending';

export type ModelDisposition = 'cache' | 'human' | 'not_needed' | 'refused';

export type ClassifiedRow = {
  rowIndex: number;
  fingerprint: string;
  bucket: RowBucket;
  proposals: CatalogProposal[];
  reusedPrior: boolean;
  modelCall: ModelDisposition;
};

export function sourceBlocked(sourceName: string | null | undefined): boolean {
  return (sourceName ?? '').toLowerCase().includes('hefame');
}

export function dictionaryVersion(entries: readonly DictionaryEntry[]): string {
  const approved = entries
    .filter((entry) => entry.status === 'approved')
    .map((entry) => `${entry.kind}:${entry.scope}:${entry.sourceName ?? ''}:${entry.term}:${entry.value ?? ''}`)
    .sort();
  if (approved.length === 0) return 'none';
  return createHash('sha256').update(approved.join('|')).digest('hex').slice(0, 16);
}

export function fingerprintOf(input: IntelligenceInput, version: string): string {
  const raw = [
    normalizeCommercialName(input.name).toUpperCase(),
    input.cn ?? '',
    input.ean ?? '',
    input.officialName ?? '',
    input.officialLaboratory ?? '',
    input.brand ?? '',
    input.manufacturer ?? '',
    CATALOG_TAXONOMY_VERSION,
    CATALOG_PROMPT_VERSION,
    version,
  ].join('|');
  return createHash('sha256').update(raw).digest('hex');
}

export function estimateCatalogCostCents(references: number): number {
  const prompt = Math.max(0, references) * 400 * (0.15 / 1_000_000);
  const completion = Math.max(0, references) * 120 * (0.6 / 1_000_000);
  return Math.round((prompt + completion) * 100 * 10000) / 10000;
}

function approvedBrand(name: string, dictionaries: readonly DictionaryEntry[], scope: IntelligenceInput['scope'], sourceName: string | null): string | null {
  const brands = dictionaries.filter((entry) => (
    entry.kind === 'brand'
    && entry.status === 'approved'
    && (entry.scope === 'global' || (scope === 'restricted' && entry.sourceName === sourceName))
  ));
  return brands.find((entry) => containsTerm(name, entry.term))?.term ?? null;
}

function rejectedBrand(name: string, dictionaries: readonly DictionaryEntry[]): boolean {
  return dictionaries.some((entry) => entry.kind === 'brand' && entry.status === 'rejected' && containsTerm(name, entry.term));
}

const CACHE_ATTRIBUTES: IntelligenceAttribute[] = [
  'normalizedName', 'brand', 'manufacturer', 'family', 'subfamily', 'genericType',
  'format', 'quantity', 'unit', 'pack', 'abbreviation',
];

export function replayCached(
  input: IntelligenceInput,
  fingerprint: string,
  stored: readonly CatalogProposal[] | undefined,
  observedAt: string
): ClassifiedRow | null {
  if (!stored) return null;
  const byAttribute = new Map(stored.map((item) => [item.attribute, item]));
  if (!CACHE_ATTRIBUTES.every((attribute) => byAttribute.has(attribute))) return null;
  const proposals = CACHE_ATTRIBUTES.map((attribute) => {
    const item = byAttribute.get(attribute)!;
    return {
      ...item,
      method: item.value ? 'prior' as const : 'abstain' as const,
      source: item.value ? 'caché' : 'ninguna',
      evidence: item.value ? `Recuperado de la caché. ${item.evidence ?? ''}`.trim() : item.evidence,
      observedAt,
      validationStatus: 'pending' as const,
      confidence: null,
    };
  });
  const inconsistency = byAttribute.get('inconsistency');
  if (inconsistency?.value) {
    proposals.push({
      ...inconsistency,
      method: 'prior',
      source: 'caché',
      observedAt,
      validationStatus: 'pending',
      confidence: null,
    });
  }
  return {
    rowIndex: input.rowIndex,
    fingerprint,
    bucket: bucketOf(proposals),
    proposals,
    reusedPrior: true,
    modelCall: 'cache',
  };
}

export function classifyReference(input: IntelligenceInput, context: IntelligenceContext): ClassifiedRow {
  const version = context.dictionaryVersion || dictionaryVersion(context.dictionaries);
  const fingerprint = fingerprintOf(input, version);
  const at = context.observedAt;
  const replay = replayCached(input, fingerprint, context.priorResults?.get(fingerprint), at);
  if (replay) return replay;
  const reusedPrior = context.priorFingerprints.has(fingerprint);
  const items: CatalogProposal[] = [];
  const normalized = normalizeCommercialName(input.name);
  items.push(proposal({
    attribute: 'normalizedName',
    value: normalized || null,
    evidence: reusedPrior ? 'Resultado anterior reutilizable para la misma versión. Las reglas locales se vuelven a aplicar.' : normalized ? 'Espacios unificados sobre el texto original.' : 'El nombre llega vacío.',
    method: reusedPrior ? 'prior' : 'rule',
    source: reusedPrior ? 'enriquecimiento anterior' : 'texto original',
    observedAt: at,
  }));

  const identity = input.officialName ? explainIdentity(input.name, input.officialName) : null;
  const blockedByMaster = identity != null && identity.contrast !== 'validated';
  if (identity && blockedByMaster) {
    items.push(proposal({
      attribute: 'inconsistency',
      value: identity.reasons.join(' '),
      evidence: input.officialName,
      method: 'master',
      source: 'maestro',
      observedAt: at,
    }));
  }

  if (input.cn || input.ean) {
    items.push(proposal({
      attribute: 'inconsistency',
      value: null,
      evidence: 'El CN y el EAN no se proponen ni se inventan.',
      method: 'identifier',
      source: 'identificador de entrada',
      observedAt: at,
    }));
  }

  const brand = input.brand?.trim()
    || (!rejectedBrand(input.name, context.dictionaries) ? approvedBrand(input.name, context.dictionaries, input.scope, input.sourceName) : null);
  items.push(proposal({
    attribute: 'brand',
    value: brand || null,
    evidence: brand ? `Marca presente en el texto: ${brand}` : 'No hay una marca aprobada en el diccionario.',
    method: input.brand?.trim() ? 'original' : brand ? 'dictionary' : 'abstain',
    source: input.brand?.trim() ? 'archivo' : 'diccionario de marcas',
    observedAt: at,
  }));

  const manufacturer = blockedByMaster ? null : (input.manufacturer?.trim() || input.officialLaboratory?.trim() || null);
  items.push(proposal({
    attribute: 'manufacturer',
    value: manufacturer,
    evidence: manufacturer ? 'Fabricante o laboratorio ya presente en el dato de entrada o en el maestro.' : 'No hay evidencia de fabricante.',
    method: input.manufacturer?.trim() ? 'original' : input.officialLaboratory && !blockedByMaster ? 'master' : 'abstain',
    source: input.manufacturer?.trim() ? 'archivo' : 'maestro',
    observedAt: at,
  }));

  const familyHit = blockedByMaster || !normalized ? null : classifyFamily(normalized);
  const rejectedFamily = context.dictionaries.some((entry) => (
    entry.kind === 'classification'
    && entry.status === 'rejected'
    && entry.familyName === familyHit?.family
    && containsTerm(normalized, entry.term)
  ));
  items.push(proposal({
    attribute: 'family',
    value: rejectedFamily ? null : familyHit?.family ?? null,
    evidence: familyHit && !rejectedFamily ? familyHit.evidence : 'Ninguna familia existente encaja con evidencia suficiente.',
    method: familyHit && !rejectedFamily ? 'rule' : 'abstain',
    source: 'taxonomía existente',
    observedAt: at,
  }));
  items.push(proposal({
    attribute: 'subfamily',
    value: rejectedFamily ? null : familyHit?.subfamily ?? null,
    evidence: familyHit?.subfamily && !rejectedFamily ? familyHit.evidence : 'No hay subfamilia existente para este texto.',
    method: familyHit?.subfamily && !rejectedFamily ? 'rule' : 'abstain',
    source: 'taxonomía existente',
    observedAt: at,
  }));

  const generic = [...context.genericTypes]
    .filter((item) => item.name.trim().length >= 8 && containsTerm(normalized, item.name))
    .sort((left, right) => right.name.length - left.name.length)[0];
  items.push(proposal({
    attribute: 'genericType',
    value: generic?.id ?? null,
    evidence: generic ? generic.name : 'Ningún tipo FF-GEN coincide con el texto.',
    method: generic ? 'master' : 'abstain',
    source: 'tipos genéricos',
    observedAt: at,
  }));

  const measure = extractMeasure(normalized);
  items.push(proposal({
    attribute: 'format',
    value: measure.ambiguous ? null : measure.format,
    evidence: measure.ambiguous ? 'Hay más de una unidad en el texto.' : measure.format,
    method: measure.format && !measure.ambiguous ? 'rule' : 'abstain',
    source: 'texto original',
    observedAt: at,
  }));
  items.push(proposal({
    attribute: 'quantity',
    value: measure.ambiguous ? null : measure.quantity,
    evidence: measure.quantity && !measure.ambiguous ? measure.format : null,
    method: measure.quantity && !measure.ambiguous ? 'rule' : 'abstain',
    source: 'texto original',
    observedAt: at,
  }));
  items.push(proposal({
    attribute: 'unit',
    value: measure.ambiguous ? null : measure.unit,
    evidence: measure.unit && !measure.ambiguous ? measure.format : null,
    method: measure.unit && !measure.ambiguous ? 'rule' : 'abstain',
    source: 'texto original',
    observedAt: at,
  }));

  const pack = extractPack(normalized);
  items.push(proposal({
    attribute: 'pack',
    value: pack?.value ?? null,
    evidence: pack?.evidence ?? null,
    method: pack ? 'rule' : 'abstain',
    source: 'texto original',
    observedAt: at,
  }));
  const abbreviation = findAbbreviation(normalized);
  items.push(proposal({
    attribute: 'abbreviation',
    value: abbreviation?.value ?? null,
    evidence: abbreviation?.evidence ?? null,
    method: abbreviation ? 'rule' : 'abstain',
    source: 'abreviaturas',
    observedAt: at,
  }));
  if (measure.ambiguous) {
    items.push(proposal({
      attribute: 'inconsistency',
      value: 'El formato es ambiguo: hay más de una unidad.',
      evidence: normalized,
      method: 'rule',
      source: 'texto original',
      observedAt: at,
    }));
  }
  if (!normalized || normalized.split(' ').length < 2) {
    items.push(proposal({
      attribute: 'inconsistency',
      value: 'La descripción está incompleta.',
      evidence: normalized || 'vacío',
      method: 'rule',
      source: 'texto original',
      observedAt: at,
    }));
  }

  const missing = items.filter((item) => item.value == null && item.attribute !== 'inconsistency');
  if (missing.length > 0) {
    const gate = externalCatalogDecision({ authorized: false, budgetCents: null, sourceName: input.sourceName });
    items.push(proposal({
      attribute: 'inconsistency',
      value: null,
      evidence: `${gate.reason} El simulador se abstiene en ${missing.length} campos.`,
      method: 'simulated',
      source: SIMULATED_MODEL_NAME,
      observedAt: at,
      model: SIMULATED_MODEL_NAME,
    }));
  }

  const checked = structurallyValid(collapseInconsistencies(items), context.genericTypes);
  return {
    rowIndex: input.rowIndex,
    fingerprint,
    bucket: bucketOf(checked.items),
    proposals: checked.items,
    reusedPrior,
    modelCall: modelDisposition(checked.items, blockedByMaster),
  };
}

function modelDisposition(items: readonly CatalogProposal[], blockedByMaster: boolean): ModelDisposition {
  if (blockedByMaster) return 'human';
  if (items.some((item) => item.attribute === 'family' && item.value)) return 'not_needed';
  return 'refused';
}

function collapseInconsistencies(items: CatalogProposal[]): CatalogProposal[] {
  const notes = items.filter((item) => item.attribute === 'inconsistency' && item.value);
  const rest = items.filter((item) => item.attribute !== 'inconsistency');
  if (notes.length === 0) return rest;
  rest.push({
    ...notes[0],
    value: notes.map((item) => item.value).join(' '),
    evidence: notes.map((item) => item.evidence).filter(Boolean).join(' '),
  });
  return rest;
}

export function bucketOf(items: readonly CatalogProposal[]): RowBucket {
  if (items.some((item) => item.attribute === 'inconsistency' && item.value)) return 'conflict';
  if (items.some((item) => item.method === 'prior' || (item.method === 'master' && item.attribute === 'manufacturer' && item.value))) return 'known';
  const family = items.find((item) => item.attribute === 'family');
  if (family?.value && (family.method === 'rule' || family.method === 'dictionary')) return 'rule';
  if (!family?.value) return 'needs_model';
  return 'pending';
}

export function summarizeClassification(rows: readonly ClassifiedRow[]): Record<RowBucket, number> & { estimatedCents: number } {
  const counts: Record<RowBucket, number> = { known: 0, rule: 0, needs_model: 0, conflict: 0, pending: 0 };
  for (const row of rows) counts[row.bucket] += 1;
  return { ...counts, estimatedCents: estimateCatalogCostCents(rows.length) };
}

export function explicitConfirmationRequired(): boolean {
  return true;
}
