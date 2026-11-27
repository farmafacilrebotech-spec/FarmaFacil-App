const PRODUCT_TYPE: Record<string, string> = {
  PARAPHARMACY: 'Parafarmacia',
  OTC: 'Sin receta',
  PRESCRIPTION: 'Con receta',
  UNKNOWN: 'Pendiente de clasificación',
  SNS_ACCESSORY: 'Efecto y accesorio',
};

const AUTHORIZATION: Record<string, string> = {
  authorized: 'Autorizado',
  suspended: 'Suspendido',
  revoked: 'Revocado',
  unknown: 'Estado no informado',
};

const COMMERCIALIZATION: Record<string, string> = {
  commercialized: 'Comercializado',
  not_commercialized: 'No comercializado',
  suspended: 'Suspendido',
  revoked: 'Revocado',
  unknown: 'No informado',
};

const PUBLICATION: Record<string, string> = {
  internal: 'Uso interno',
  blocked: 'Bloqueado',
  pending_legal_review: 'Pendiente de revisión',
  published: 'Publicado',
};

const VALIDATION: Record<string, string> = {
  pending: 'Pendiente',
  confirmed: 'Validado',
  conflict: 'Con conflicto',
  rejected: 'Rechazado',
};

const ALERT: Record<string, string> = {
  medicine_created: 'Medicamento nuevo',
  presentation_created: 'Presentación nueva',
  suspended: 'Suspensión',
  revoked: 'Revocación',
  prescription_changed: 'Cambio de receta',
  commercialization_changed: 'Cambio de comercialización',
  leaflet_changed: 'Prospecto actualizado',
  technical_sheet_changed: 'Ficha técnica actualizada',
  safety_note: 'Nota de seguridad',
  safety_material: 'Material de seguridad',
  photo_changed: 'Cambio de fotografía',
  classification_inconsistency: 'Clasificación inconsistente',
  registry_withdrawal: 'Baja confirmada',
};

const PHOTO_KIND: Record<string, string> = {
  materialas: 'Envase',
  formafarmac: 'Forma farmacéutica',
  other: 'Otra',
};

export function labelOf(table: Record<string, string>, value: string | null | undefined): string {
  if (!value) return 'No informado';
  return table[value] ?? 'No informado';
}

export const labels = {
  productType: (value: string | null | undefined) => labelOf(PRODUCT_TYPE, value),
  authorization: (value: string | null | undefined) => labelOf(AUTHORIZATION, value),
  commercialization: (value: string | null | undefined) => labelOf(COMMERCIALIZATION, value),
  publication: (value: string | null | undefined) => labelOf(PUBLICATION, value),
  validation: (value: string | null | undefined) => labelOf(VALIDATION, value),
  alert: (value: string | null | undefined) => labelOf(ALERT, value),
  photoKind: (value: string | null | undefined) => labelOf(PHOTO_KIND, value),
};

export type ImageAvailability = 'none' | 'pending' | 'authorized';

export function imageAvailability(input: {
  hasPhoto: boolean;
  photoAuthorized: boolean;
}): ImageAvailability {
  if (!input.hasPhoto) return 'none';
  if (input.photoAuthorized) return 'authorized';
  return 'pending';
}

export function imageAvailabilityLabel(state: ImageAvailability): string {
  if (state === 'none') return 'Sin imagen';
  if (state === 'authorized') return 'Imagen autorizada para publicación';
  return 'Imagen disponible. Derechos de reutilización pendientes de verificar.';
}
