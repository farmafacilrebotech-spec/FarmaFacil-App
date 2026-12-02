import { familyAllowed, type CatalogProposal, type IntelligenceAttribute } from './schema.ts';
import { familyAskable } from './rules.ts';

const RESOLVED = new Set(['original', 'identifier', 'master', 'dictionary', 'rule', 'prior']);
const IDENTIFIER_PATTERN = /^\d{8}$|^\d{12,14}$|^\d{6,7}$/;
const FAMILIES_WITH_SUBFAMILIES = new Set(['Dermocosmética', 'Protección solar', 'Bebé e infantil']);

export function isProtectedProposal(item: CatalogProposal): boolean {
  if (item.protected) return true;
  if (item.validationStatus === 'accepted') return true;
  if (item.attribute === 'normalizedName' && item.value) return true;
  return RESOLVED.has(item.method) && item.value != null;
}

export function pendingAttributes(
  items: readonly CatalogProposal[],
  name: string,
  blockedByMaster: boolean,
): IntelligenceAttribute[] {
  if (blockedByMaster) return [];
  const byName = new Map(items.map((item) => [item.attribute, item]));
  const pending: IntelligenceAttribute[] = [];
  const brand = byName.get('brand');
  const family = byName.get('family');
  const subfamily = byName.get('subfamily');
  const ambiguous = brand?.abstentionReason?.includes('más de una marca') === true;
  const canLookAtBrand = Boolean(family?.value) || familyAskable(name);
  if (brand && !brand.value && !brand.protected && !ambiguous && canLookAtBrand) pending.push('brand');
  if (family && !family.value && !family.protected && familyAskable(name)) pending.push('family');
  const familyForSubfamily = family?.value;
  if (
    subfamily && !subfamily.value && !subfamily.protected
    && ((familyForSubfamily && FAMILIES_WITH_SUBFAMILIES.has(familyForSubfamily)) || pending.includes('family'))
  ) {
    pending.push('subfamily');
  }
  return pending;
}

export function keepProtected(current: CatalogProposal, incoming: string | null): CatalogProposal {
  if (!incoming || incoming === current.value) return current;
  if (isProtectedProposal(current)) {
    return {
      ...current,
      protected: true,
      discrepancy: incoming,
      evidence: `${current.evidence ?? 'Dato protegido.'} Propuesta no aplicada: ${incoming}.`.trim(),
    };
  }
  return current;
}

export function dictionaryWriteAllowed(method: string): boolean {
  return method === 'rule' || method === 'dictionary' || method === 'original';
}

export function applyModelBundle(
  items: readonly CatalogProposal[],
  pending: readonly IntelligenceAttribute[],
  incoming: Partial<Record<IntelligenceAttribute, string | null>>,
): CatalogProposal[] {
  return items.map((item) => {
    if (!(item.attribute in incoming)) return item;
    const value = incoming[item.attribute] ?? null;
    if (!value) return item;
    if (IDENTIFIER_PATTERN.test(value)) {
      return {
        ...item,
        discrepancy: value,
        abstentionReason: 'Un identificador no puede proponerse.',
        evidence: 'La respuesta trae un identificador. No se aplica.',
      };
    }
    if (isProtectedProposal(item) || !pending.includes(item.attribute)) return keepProtected(item, value);
    if (item.attribute === 'family' && !familyAllowed(value)) {
      return {
        ...item,
        discrepancy: value,
        abstentionReason: 'La familia no existe en la taxonomía.',
        evidence: 'La familia propuesta no existe. No se crea una categoría.',
      };
    }
    return {
      ...item,
      value,
      method: 'model',
      source: 'propuesta de IA, no verificada',
      evidence: 'Propuesta agrupada pendiente de revisión humana.',
      confidence: null,
      protected: false,
      discrepancy: null,
      abstentionReason: null,
      validationStatus: 'pending',
    };
  });
}
