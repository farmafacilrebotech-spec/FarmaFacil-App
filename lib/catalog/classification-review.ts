/**
 * Revisión de clasificación: discrepancias, confianza heurística y filtros.
 * Las puntuaciones no son probabilidades verificadas.
 */

import { classifyProductSemantics, type SemanticClassification, type SemanticProductInput } from './semantic-classify.ts';
import { foldTaxonomy, subcategoryBelongsToCategory } from './master-taxonomy.ts';
import { proposedSubcategoryExists } from './taxonomy-proposal.ts';

export type ClassificationIssue =
  | 'correct'
  | 'doubtful'
  | 'missing_category'
  | 'incomplete'
  | 'discrepancy'
  | 'pending_authorization'
  | 'without_photo'
  | 'without_cn_ean';

export type ClassificationReview = {
  conventional: SemanticClassification;
  ai: SemanticClassification | null;
  acceptedCategory: string | null;
  acceptedSubcategory: string | null;
  acceptedFamily: string | null;
  discrepancy: boolean;
  discrepancyReason: string | null;
  issues: ClassificationIssue[];
  pendingFields: string[];
  confidence: number;
  confidenceExplanation: string;
  provenance: string;
};

export function explainHeuristicConfidence(classified: SemanticClassification, input: SemanticProductInput): string {
  const identity = foldTaxonomy([input.name, input.format, input.brand].filter(Boolean).join(' '));
  const fromName = Boolean(classified.evidence && identity);
  return [
    'Puntuación heurística, no es una probabilidad verificada.',
    fromName ? 'Pesa más la identidad del nombre y el formato.' : 'Hay poca identidad en el nombre.',
    classified.subcategoryProposal && !classified.subcategory
      ? 'Falta una subcategoría adecuada en la taxonomía vigente; se propone una nueva para revisión.'
      : classified.subcategory
        ? 'La subcategoría pertenece a la taxonomía vigente o al Maestro de 100 tipos.'
        : 'No hay subcategoría asignada.',
    `Evidencia: ${classified.evidence || classified.origin || 'insuficiente'}.`,
  ].join(' ');
}

export function compareClassifications(
  conventional: SemanticClassification,
  ai: SemanticClassification | null
): { discrepancy: boolean; reason: string | null } {
  if (!ai?.category && !ai?.subcategory) return { discrepancy: false, reason: null };
  const categoryDiff = Boolean(conventional.category && ai.category && foldTaxonomy(conventional.category) !== foldTaxonomy(ai.category));
  const subDiff = Boolean(conventional.subcategory && ai.subcategory && foldTaxonomy(conventional.subcategory) !== foldTaxonomy(ai.subcategory));
  if (!categoryDiff && !subDiff) return { discrepancy: false, reason: null };
  return {
    discrepancy: true,
    reason: [
      categoryDiff ? `Categoría convencional «${conventional.category}» frente a IA «${ai.category}».` : null,
      subDiff ? `Subcategoría convencional «${conventional.subcategory}» frente a IA «${ai.subcategory}».` : null,
      conventional.evidence ? `Motivo convencional: ${conventional.evidence}.` : null,
      ai.evidence ? `Motivo IA: ${ai.evidence}.` : null,
    ].filter(Boolean).join(' '),
  };
}

export function reviewProductClassification(input: SemanticProductInput & {
  cn?: string | null;
  ean?: string | null;
  description?: string | null;
  hasPhoto?: boolean;
  pendingAuthorization?: boolean;
  aiClassification?: SemanticClassification | null;
  validated?: boolean;
}): ClassificationReview {
  const conventional = classifyProductSemantics(input);
  const ai = input.aiClassification ?? null;
  const compared = compareClassifications(conventional, ai);
  const pendingFields: string[] = [];
  if (!input.name?.trim()) pendingFields.push('nombre');
  if (!input.description?.trim()) pendingFields.push('descripción');
  if (!input.format?.trim()) pendingFields.push('presentación');
  if (!conventional.category) pendingFields.push('categoría');
  if (!conventional.subcategory && !conventional.subcategoryProposal) pendingFields.push('subcategoría');
  if (!input.cn && !input.ean) pendingFields.push('CN o EAN');

  const issues: ClassificationIssue[] = [];
  if (pendingFields.includes('nombre') || pendingFields.includes('descripción')) issues.push('incomplete');
  if (!conventional.category || (conventional.subcategoryProposal && !conventional.subcategory)) issues.push('missing_category');
  if (compared.discrepancy) issues.push('discrepancy');
  if (conventional.confidence > 0 && conventional.confidence < 0.86) issues.push('doubtful');
  if (conventional.subcategory && conventional.category && !subcategoryBelongsToCategory(conventional.category, conventional.subcategory)
    && !proposedSubcategoryExists(conventional.category, conventional.subcategory)) {
    issues.push('doubtful');
  }
  if (input.pendingAuthorization) issues.push('pending_authorization');
  if (input.hasPhoto === false) issues.push('without_photo');
  if (!input.cn && !input.ean) issues.push('without_cn_ean');
  const classificationOk = Boolean(conventional.category && conventional.subcategory)
    && !issues.includes('doubtful')
    && !issues.includes('missing_category')
    && !issues.includes('discrepancy')
    && !issues.includes('incomplete');
  if (classificationOk) issues.unshift('correct');

  return {
    conventional,
    ai,
    acceptedCategory: input.validated ? conventional.category : null,
    acceptedSubcategory: input.validated ? conventional.subcategory : null,
    acceptedFamily: input.validated ? conventional.family : null,
    discrepancy: compared.discrepancy,
    discrepancyReason: compared.reason,
    issues: [...new Set(issues)],
    pendingFields,
    confidence: conventional.confidence,
    confidenceExplanation: explainHeuristicConfidence(conventional, input),
    provenance: input.validated ? 'Dato validado por SuperAdmin' : 'Propuesta convencional',
  };
}

export function matchesClassificationFilter(
  review: ClassificationReview,
  filter: string
): boolean {
  if (!filter) return true;
  if (filter === 'correct') return review.issues.includes('correct');
  if (filter === 'doubtful') return review.issues.includes('doubtful');
  if (filter === 'missing_category') return review.issues.includes('missing_category');
  if (filter === 'incomplete') return review.issues.includes('incomplete');
  if (filter === 'discrepancy') return review.issues.includes('discrepancy');
  if (filter === 'pending_authorization') return review.issues.includes('pending_authorization');
  if (filter === 'without_photo') return review.issues.includes('without_photo');
  if (filter === 'without_cn_ean') return review.issues.includes('without_cn_ean');
  return true;
}
