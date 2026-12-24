import { classifyProductSemantics } from '../semantic-classify.ts';
import { reviewProductClassification } from '../classification-review.ts';
import { normalizePresentationFormat } from '../presentation-format.ts';

export type ReviewTone = 'green' | 'yellow' | 'red';

export type ReviewPayload = {
  cn?: string | null;
  ean?: string | null;
  name?: string | null;
  brand?: string | null;
  laboratory?: string | null;
  category?: string | null;
  categoryProposal?: string | null;
  categoryOrigin?: string | null;
  description?: string | null;
  format?: string | null;
  channel?: string | null;
  supplierRef?: string | null;
  recommendedPrice?: string | null;
  purposeHint?: string | null;
  usageHint?: string | null;
  synonyms?: string | null;
  keywords?: string | null;
  ingredients?: string | null;
  subcategory?: string | null;
  family?: string | null;
  subcategoryProposal?: string | null;
  familyProposal?: string | null;
  classificationAccepted?: string | null;
  conventionalCategory?: string | null;
  conventionalSubcategory?: string | null;
  aiCategory?: string | null;
  aiSubcategory?: string | null;
  classificationDiscrepancy?: boolean | null;
  confidenceExplanation?: string | null;
  fieldSources?: Record<string, { source?: string; method?: string; confidence?: number; locator?: string; validated?: boolean }>;
  changes?: Array<{ field: string; before: string | null; after: string | null; blocked?: boolean }>;
};

export type ReviewRow = {
  id: string;
  row_index: number;
  page_label: string | null;
  status: string;
  match_kind: string | null;
  match_ref_id: string | null;
  medicine_excluded: boolean;
  confidence: number;
  payload: ReviewPayload;
  issues: string[];
  review_action: string | null;
};

export type ReviewImage = {
  id: string;
  row_id: string | null;
  file_name: string;
  image_kind: string;
  quality: string;
  correspondence: string;
  selected: boolean;
  withdrawn: boolean;
};

export type ReviewImportMeta = {
  rights: string;
  imageRights: string;
  laboratory: string | null;
  sourceName?: string | null;
  brand?: string | null;
  actorName: string | null;
  createdAt: string | null;
  confirmedAt: string | null;
  status: string;
  aiAuthorized?: boolean;
  aiAuthorizedName?: string | null;
  aiAuthorizedAt?: string | null;
};

export const REVIEW_COLUMNS = [
  { id: 'select', label: 'Selección', locked: true },
  { id: 'thumb', label: 'Fotografía', locked: true },
  { id: 'cn', label: 'CN' },
  { id: 'ean', label: 'EAN' },
  { id: 'supplierRef', label: 'Código proveedor' },
  { id: 'name', label: 'Nombre' },
  { id: 'brand', label: 'Marca' },
  { id: 'laboratory', label: 'Laboratorio' },
  { id: 'format', label: 'Presentación' },
  { id: 'category', label: 'Categoría' },
  { id: 'description', label: 'Descripción' },
  { id: 'recommendedPrice', label: 'PVPR recomendado' },
  { id: 'status', label: 'Estado' },
  { id: 'issues', label: 'Incidencias' },
  { id: 'edit', label: 'Editar', locked: true },
] as const;

export type ReviewColumnId = (typeof REVIEW_COLUMNS)[number]['id'];

export type ReviewFilter = {
  query: string;
  indicator: string;
  tone: string;
  photo: string;
  description: string;
  cn: string;
  status: string;
};

export function rightsCleared(value: string | null | undefined): boolean {
  return value === 'commercial_cleared' || value === 'tenant_owned';
}

export function internalUseAllowed(value: string | null | undefined): boolean {
  return value === 'commercial_cleared'
    || value === 'tenant_owned'
    || value === 'internal_only_attribution_required';
}

export function publicationAllowed(value: string | null | undefined): boolean {
  return value === 'commercial_cleared';
}

export function rightsPending(meta: Pick<ReviewImportMeta, 'rights' | 'imageRights'>): boolean {
  return !internalUseAllowed(meta.rights) || !internalUseAllowed(meta.imageRights);
}

export function textRightsPending(meta: Pick<ReviewImportMeta, 'rights'>): boolean {
  return !internalUseAllowed(meta.rights);
}

export function imageRightsPending(meta: Pick<ReviewImportMeta, 'imageRights'>): boolean {
  return !internalUseAllowed(meta.imageRights);
}

export function statusLabel(status: string, reviewAction: string | null): string {
  if (reviewAction === 'approved') return 'Aprobado';
  if (reviewAction === 'rejected' || status === 'rejected') return 'Rechazado';
  const labels: Record<string, string> = {
    existing: 'Existente',
    enriched: 'Para enriquecer',
    new: 'Nuevo',
    review: 'Pendiente',
    conflict: 'Conflicto',
    duplicate: 'Duplicado',
    medicine: 'Medicamento',
    pending: 'Pendiente',
    approved: 'Aprobado',
  };
  return labels[status] ?? 'Pendiente';
}

export function fieldLabel(field: string): string {
  const labels: Record<string, string> = {
    display_name: 'Nombre',
    brand: 'Marca',
    laboratory_name: 'Laboratorio',
    format_label: 'Presentación',
    family_label: 'Categoría',
    subfamily_label: 'Subcategoría',
    description: 'Descripción',
  };
  return labels[field] ?? field;
}

export function splitPresentation(format: string | null | undefined): { presentation: string; channel: string | null } {
  const raw = String(format ?? '').trim();
  if (!raw) return { presentation: '', channel: null };
  const web = /\s*[·•|,/-]\s*web\s*$/i.test(raw) || /\bweb\b/i.test(raw);
  const presentation = raw
    .replace(/\s*[·•|,/-]\s*web\s*$/i, '')
    .replace(/\bweb\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { presentation, channel: web ? 'web' : null };
}

export function proposeCategory(payload: ReviewPayload): { category: string; origin: string } | null {
  if (payload.category) return null;
  const classified = classifyProductSemantics({
    name: payload.name,
    description: payload.description,
    brand: payload.brand,
    format: payload.format,
    purpose: payload.purposeHint,
  });
  if (classified.category) return { category: classified.category, origin: classified.origin };
  return classified.categoryProposal ? { category: classified.categoryProposal, origin: classified.origin } : null;
}

export function normalizeReviewPayload(payload: ReviewPayload): ReviewPayload {
  const split = splitPresentation(payload.format);
  const proposal = proposeCategory({ ...payload, format: split.presentation });
  return {
    ...payload,
    format: normalizePresentationFormat(split.presentation || payload.format) || payload.format || null,
    channel: payload.channel ?? split.channel,
    categoryProposal: payload.category ? null : (payload.categoryProposal ?? proposal?.category ?? null),
    categoryOrigin: payload.category ? null : (payload.categoryOrigin ?? proposal?.origin ?? null),
  };
}

export function rowImages(rowId: string, images: ReviewImage[]): ReviewImage[] {
  return images.filter((image) => image.row_id === rowId && !image.withdrawn);
}

export function primaryImage(rowId: string, images: ReviewImage[]): ReviewImage | null {
  const owned = rowImages(rowId, images);
  return owned.find((image) => image.correspondence === 'matched') ?? owned[0] ?? null;
}

export function reviewTone(row: ReviewRow, images: ReviewImage[]): ReviewTone {
  if (row.status === 'conflict' || row.status === 'duplicate' || row.status === 'medicine' || row.medicine_excluded) {
    return 'red';
  }
  const issues = row.issues ?? [];
  if (issues.some((issue) => /conflicto|inválido|no coincide|apuntan a referencias distintas/i.test(issue))) {
    return 'red';
  }
  if (row.review_action === 'approved') return 'green';
  const payload = row.payload ?? {};
  const identified = Boolean(payload.cn || payload.ean || payload.supplierRef);
  const complete = Boolean(payload.name && payload.description && primaryImage(row.id, images) && payload.recommendedPrice);
  if (!identified || !complete || !payload.cn) return 'yellow';
  return 'green';
}

export function canApproveRow(row: ReviewRow): boolean {
  if (row.medicine_excluded || row.status === 'conflict' || row.status === 'duplicate' || row.status === 'medicine') {
    return false;
  }
  const payload = row.payload ?? {};
  return Boolean(payload.name && (payload.cn || payload.ean || payload.supplierRef));
}

export function incorporationBlockReason(row: ReviewRow, meta: ReviewImportMeta, images: ReviewImage[]): string | null {
  if (row.review_action !== 'approved') return 'Pendiente de validación de datos';
  if (!canApproveRow(row)) return 'Datos insuficientes o en conflicto';
  if (textRightsPending(meta)) return 'Autorización de textos pendiente';
  if (primaryImage(row.id, images) && imageRightsPending(meta) && !textRightsPending(meta)) {
    return null;
  }
  return null;
}

export function isReadyToIncorporate(row: ReviewRow, meta: ReviewImportMeta): boolean {
  return row.review_action === 'approved' && canApproveRow(row) && !textRightsPending(meta);
}

export function indicatorCounts(rows: ReviewRow[], images: ReviewImage[], meta: ReviewImportMeta) {
  const withPhoto = rows.filter((row) => primaryImage(row.id, images)).length;
  const approved = rows.filter((row) => row.review_action === 'approved').length;
  return {
    detected: rows.length,
    approved,
    pending: rows.filter((row) => row.review_action !== 'approved' && row.review_action !== 'rejected').length,
    withPhoto,
    withoutCn: rows.filter((row) => !row.payload?.cn).length,
    conflicts: rows.filter((row) => row.status === 'conflict' || row.status === 'duplicate').length,
    pendingRights: rows.filter((row) => row.review_action === 'approved' && textRightsPending(meta)).length,
    pendingTextRights: textRightsPending(meta) ? rows.length : 0,
    pendingImageRights: imageRightsPending(meta) ? rows.filter((row) => primaryImage(row.id, images)).length || rows.length : 0,
    pendingInternalIncorporation: rows.filter((row) => row.review_action === 'approved' && (textRightsPending(meta) || (primaryImage(row.id, images) && imageRightsPending(meta)))).length,
    ready: rows.filter((row) => isReadyToIncorporate(row, meta)).length,
    new: rows.filter((row) => !row.match_ref_id && row.status !== 'conflict' && row.status !== 'medicine' && !row.medicine_excluded).length,
    enrich: rows.filter((row) => row.status === 'enriched' || (row.match_ref_id && row.status !== 'existing')).length,
    withoutPhoto: rows.length - withPhoto,
    withDescription: rows.filter((row) => Boolean(row.payload?.description)).length,
    classificationCorrect: rows.filter((row) => classificationIssues(row, images, meta).includes('correct')).length,
    classificationDoubtful: rows.filter((row) => classificationIssues(row, images, meta).includes('doubtful')).length,
    missingCategory: rows.filter((row) => classificationIssues(row, images, meta).includes('missing_category')).length,
    incomplete: rows.filter((row) => classificationIssues(row, images, meta).includes('incomplete')).length,
    discrepancy: rows.filter((row) => classificationIssues(row, images, meta).includes('discrepancy')).length,
    withoutCnEan: rows.filter((row) => !row.payload?.cn && !row.payload?.ean).length,
  };
}

export function classificationIssues(row: ReviewRow, images: ReviewImage[], meta: ReviewImportMeta) {
  const payload = row.payload ?? {};
  return reviewProductClassification({
    name: payload.name,
    description: payload.description,
    brand: payload.brand,
    format: payload.format,
    purpose: payload.purposeHint,
    cn: payload.cn,
    ean: payload.ean,
    hasPhoto: Boolean(primaryImage(row.id, images)),
    pendingAuthorization: textRightsPending(meta) || imageRightsPending(meta),
    aiClassification: payload.aiCategory
      ? {
          category: payload.aiCategory,
          subcategory: payload.aiSubcategory ?? null,
          family: null,
          categoryProposal: null,
          subcategoryProposal: null,
          familyProposal: null,
          origin: 'Propuesta de IA',
          confidence: 0.7,
          evidence: 'Propuesta de IA',
        }
      : null,
  }).issues;
}

export function matchesFilter(row: ReviewRow, images: ReviewImage[], meta: ReviewImportMeta, filter: ReviewFilter): boolean {
  const payload = row.payload ?? {};
  const haystack = [
    payload.cn, payload.ean, payload.supplierRef, payload.name, payload.brand, payload.laboratory,
    payload.format, payload.category, payload.categoryProposal, payload.description, payload.recommendedPrice,
  ].join(' ').toLowerCase();
  if (filter.query && !haystack.includes(filter.query.toLowerCase())) return false;
  if (filter.tone && reviewTone(row, images) !== filter.tone) return false;
  if (filter.photo === 'con' && !primaryImage(row.id, images)) return false;
  if (filter.photo === 'sin' && primaryImage(row.id, images)) return false;
  if (filter.description === 'con' && !payload.description) return false;
  if (filter.description === 'sin' && payload.description) return false;
  if (filter.cn === 'sin' && payload.cn) return false;
  if (filter.cn === 'con' && !payload.cn) return false;
  if (filter.status === 'approved' && row.review_action !== 'approved') return false;
  if (filter.status && filter.status !== 'approved' && row.status !== filter.status && row.review_action !== filter.status) return false;
  if (filter.indicator === 'approved' && row.review_action !== 'approved') return false;
  if (filter.indicator === 'pending' && (row.review_action === 'approved' || row.review_action === 'rejected')) return false;
  if (filter.indicator === 'new' && !(!row.match_ref_id && row.status !== 'conflict' && row.status !== 'medicine')) return false;
  if (filter.indicator === 'enrich' && !(row.status === 'enriched' || (row.match_ref_id && row.status !== 'existing'))) return false;
  if (filter.indicator === 'withPhoto' && !primaryImage(row.id, images)) return false;
  if (filter.indicator === 'withoutPhoto' && primaryImage(row.id, images)) return false;
  if (filter.indicator === 'withDescription' && !payload.description) return false;
  if (filter.indicator === 'withoutCn' && payload.cn) return false;
  if (filter.indicator === 'withoutCnEan' && (payload.cn || payload.ean)) return false;
  if (['classificationCorrect', 'classificationDoubtful', 'missingCategory', 'incomplete', 'discrepancy'].includes(filter.indicator)) {
    const issues = classificationIssues(row, images, meta);
    if (filter.indicator === 'classificationCorrect' && !issues.includes('correct')) return false;
    if (filter.indicator === 'classificationDoubtful' && !issues.includes('doubtful')) return false;
    if (filter.indicator === 'missingCategory' && !issues.includes('missing_category')) return false;
    if (filter.indicator === 'incomplete' && !issues.includes('incomplete')) return false;
    if (filter.indicator === 'discrepancy' && !issues.includes('discrepancy') && !payload.classificationDiscrepancy) return false;
  }
  if (filter.indicator === 'conflicts' && row.status !== 'conflict' && row.status !== 'duplicate') return false;
  if (filter.indicator === 'pendingRights' && !(row.review_action === 'approved' && textRightsPending(meta))) return false;
  if (filter.indicator === 'pendingTextRights' && !textRightsPending(meta)) return false;
  if (filter.indicator === 'pendingImageRights' && !imageRightsPending(meta)) return false;
  if (filter.indicator === 'pendingInternalIncorporation' && !(row.review_action === 'approved' && (textRightsPending(meta) || imageRightsPending(meta)))) return false;
  if (filter.indicator === 'ready' && !isReadyToIncorporate(row, meta)) return false;
  if (filter.indicator === 'issues' && reviewTone(row, images) === 'green' && !(row.issues ?? []).length) return false;
  return true;
}

export function confirmPreview(rows: ReviewRow[], meta: ReviewImportMeta, images: ReviewImage[] = []) {
  const approved = rows.filter((row) => row.review_action === 'approved' && canApproveRow(row));
  const incorporable = approved.filter((row) => isReadyToIncorporate(row, meta));
  const blocked = approved.filter((row) => !isReadyToIncorporate(row, meta));
  const reasons = [...new Set(blocked.map((row) => incorporationBlockReason(row, meta, images)).filter(Boolean))] as string[];
  return {
    aprobados: approved.length,
    altas: incorporable.filter((row) => !row.match_ref_id).length,
    enriquecimientos: incorporable.filter((row) => Boolean(row.match_ref_id)).length,
    incorporables: incorporable.length,
    bloqueados: blocked.length,
    motivoBloqueo: reasons[0] ?? (blocked.length ? 'Incorporación bloqueada' : null),
    exclusiones: rows.filter((row) => row.review_action === 'rejected' || row.status === 'rejected' || row.medicine_excluded || row.status === 'medicine').length,
    conflictos: rows.filter((row) => row.status === 'conflict' || row.status === 'duplicate').length,
    pendientes: rows.filter((row) => row.review_action !== 'approved' && row.review_action !== 'rejected').length,
    autorizadosPublicacion: publicationAllowed(meta.rights) && publicationAllowed(meta.imageRights) ? incorporable.length : 0,
    pendientesPermisos: approved.filter(() => !publicationAllowed(meta.rights) || !publicationAllowed(meta.imageRights)).length,
    derechosPendientes: rightsPending(meta),
    textosPendientes: textRightsPending(meta),
    imagenesPendientes: imageRightsPending(meta),
    publicacionFarmacias: 0,
  };
}

export function visibleChanges(payload: ReviewPayload) {
  return (payload.changes ?? []).filter((change) => change.before);
}

export function approvalMessage(action: string, count: number): string {
  if (action === 'approve' || action === 'approve_valid' || action === 'approve_verified') {
    return count === 1 ? '1 producto aprobado correctamente' : `${count} productos aprobados correctamente`;
  }
  if (action === 'reject') {
    return count === 1 ? '1 producto rechazado correctamente' : `${count} productos rechazados correctamente`;
  }
  if (action === 'undo') {
    return count === 1 ? '1 aprobación deshecha correctamente' : `${count} aprobaciones deshechas correctamente`;
  }
  return 'Revisión actualizada correctamente';
}
