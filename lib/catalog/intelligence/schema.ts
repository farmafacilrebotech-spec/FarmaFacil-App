import {
  FF_TAXONOMY_CATEGORIES,
  FF_TAXONOMY_SUBCATEGORIES,
} from '../taxonomy.ts';
import { CATALOG_PROMPT_VERSION, CATALOG_TAXONOMY_VERSION } from './instructions.ts';

export const INTELLIGENCE_ATTRIBUTES = [
  'normalizedName',
  'brand',
  'manufacturer',
  'format',
  'quantity',
  'unit',
  'family',
  'subfamily',
  'genericType',
  'pack',
  'abbreviation',
  'inconsistency',
] as const;

export type IntelligenceAttribute = (typeof INTELLIGENCE_ATTRIBUTES)[number];

export type IntelligenceMethod =
  | 'original'
  | 'identifier'
  | 'master'
  | 'dictionary'
  | 'rule'
  | 'prior'
  | 'simulated'
  | 'model'
  | 'abstain';

export type ProposalStatus = 'pending' | 'accepted' | 'rejected';

export type CatalogProposal = {
  attribute: IntelligenceAttribute;
  value: string | null;
  evidence: string | null;
  method: IntelligenceMethod;
  source: string;
  confidence: number | null;
  model: string | null;
  promptVersion: string;
  taxonomyVersion: string;
  observedAt: string;
  validationStatus: ProposalStatus;
  protected: boolean;
  discrepancy: string | null;
  abstentionReason: string | null;
};

export type GenericTypeRef = { id: string; name: string };

export type DictionaryEntry = {
  kind: 'brand' | 'abbreviation' | 'classification';
  scope: 'global' | 'restricted';
  sourceName: string | null;
  term: string;
  value: string | null;
  familyName: string | null;
  subfamilyName: string | null;
  status: 'approved' | 'rejected';
  evidence?: string | null;
  createdAt?: string;
};

export type MasterHit = {
  cn: string | null;
  ean: string | null;
  displayName: string;
  laboratory: string | null;
};

export type IntelligenceInput = {
  rowIndex: number;
  name: string;
  cn: string | null;
  ean: string | null;
  brand: string | null;
  manufacturer: string | null;
  officialName: string | null;
  officialLaboratory: string | null;
  sourceName: string | null;
  scope: 'global' | 'restricted';
};

export type IntelligenceContext = {
  dictionaries: readonly DictionaryEntry[];
  genericTypes: readonly GenericTypeRef[];
  priorFingerprints: ReadonlySet<string>;
  priorResults?: ReadonlyMap<string, readonly CatalogProposal[]>;
  observedAt: string;
  dictionaryVersion: string;
  attributeHybrid?: boolean;
};

export const COMMERCIAL_FAMILIES = FF_TAXONOMY_CATEGORIES
  .filter((category) => category.isCommercial && category.slug !== 'otros_productos')
  .map((category) => category.name);

export const COMMERCIAL_SUBFAMILIES = FF_TAXONOMY_SUBCATEGORIES.map((item) => item.name);

const FAMILY_OF_SUBFAMILY = new Map(
  FF_TAXONOMY_SUBCATEGORIES.map((item) => {
    const family = FF_TAXONOMY_CATEGORIES.find((category) => category.slug === item.categorySlug);
    return [item.name, family?.name ?? ''];
  })
);

export function familyAllowed(value: string | null): boolean {
  return value == null || COMMERCIAL_FAMILIES.includes(value);
}

export function subfamilyAllowed(family: string | null, subfamily: string | null): boolean {
  if (subfamily == null) return true;
  return FAMILY_OF_SUBFAMILY.get(subfamily) === family;
}

export function blankProposal(
  attribute: IntelligenceAttribute,
  observedAt: string,
  evidence: string | null = null
): CatalogProposal {
  return {
    attribute,
    value: null,
    evidence,
    method: 'abstain',
    source: 'ninguna',
    confidence: null,
    model: null,
    promptVersion: CATALOG_PROMPT_VERSION,
    taxonomyVersion: CATALOG_TAXONOMY_VERSION,
    observedAt,
    validationStatus: 'pending',
    protected: false,
    discrepancy: null,
    abstentionReason: evidence,
  };
}

export function proposal(input: {
  attribute: IntelligenceAttribute;
  value: string | null;
  evidence: string | null;
  method: IntelligenceMethod;
  source: string;
  observedAt: string;
  model?: string | null;
  protected?: boolean;
  discrepancy?: string | null;
}): CatalogProposal {
  const abstained = input.value == null;
  return {
    attribute: input.attribute,
    value: input.value,
    evidence: input.evidence,
    method: abstained ? 'abstain' : input.method,
    source: abstained ? 'ninguna' : input.source,
    confidence: null,
    model: input.model ?? null,
    promptVersion: CATALOG_PROMPT_VERSION,
    taxonomyVersion: CATALOG_TAXONOMY_VERSION,
    observedAt: input.observedAt,
    validationStatus: 'pending',
    protected: input.protected ?? false,
    discrepancy: input.discrepancy ?? null,
    abstentionReason: abstained ? input.evidence : null,
  };
}

const IDENTIFIER_PATTERN = /^\d{8}$|^\d{12,14}$|^\d{6,7}$/;

export function structurallyValid(
  items: readonly CatalogProposal[],
  genericTypes: readonly GenericTypeRef[]
): { ok: true; items: CatalogProposal[] } | { ok: false; items: CatalogProposal[]; reason: string } {
  const genericIds = new Set(genericTypes.map((item) => item.id));
  const next = items.map((item) => ({ ...item }));
  let reason = '';
  for (const item of next) {
    if (item.value && IDENTIFIER_PATTERN.test(item.value) && item.attribute !== 'genericType' && item.attribute !== 'quantity') {
      reason = 'Un identificador no puede salir como dato propuesto.';
      item.value = null;
      item.method = 'abstain';
      item.evidence = reason;
    }
    if (item.attribute === 'family' && !familyAllowed(item.value)) {
      reason = 'La familia no existe en la taxonomía.';
      item.value = null;
      item.method = 'abstain';
      item.evidence = reason;
    }
    if (item.attribute === 'genericType' && item.value && !genericIds.has(item.value)) {
      reason = 'El tipo genérico no existe.';
      item.value = null;
      item.method = 'abstain';
      item.evidence = reason;
    }
    if (item.value && !item.evidence) {
      reason = 'Una propuesta con valor necesita evidencia.';
      item.value = null;
      item.method = 'abstain';
      item.evidence = reason;
    }
  }
  const family = next.find((item) => item.attribute === 'family')?.value ?? null;
  const subfamily = next.find((item) => item.attribute === 'subfamily');
  if (subfamily && !subfamilyAllowed(family, subfamily.value)) {
    reason = 'La subfamilia no pertenece a la familia.';
    subfamily.value = null;
    subfamily.method = 'abstain';
    subfamily.evidence = reason;
  }
  return reason ? { ok: false, items: next, reason } : { ok: true, items: next };
}
