/**
 * Elegibilidad de productos para el catálogo público QR (sin CIMA).
 *
 * Camino principal: `classification_status` (mig. 089).
 *   - `excluded_medicine`        → NUNCA en catálogo público.
 *   - `pending_classification`   → excluido SOLO si además no tiene categoría
 *                                  (elegibilidad desconocida). Con categoría de
 *                                  familia origen (import 090) sigue visible: si no,
 *                                  se ocultaría media parafarmacia importada.
 *   - `classified` / `review` / null → visibles salvo heurística fuerte.
 *
 * Heurística de nombre: conservadora y solo como red de seguridad (principios
 * activos de uso clínico claro + pauta mg/g en forma farmacéutica). No sustituye
 * a la clasificación. Espejo SQL: migración 126 (`ff_public_catalog_name_looks_like_rx_v1`).
 */

export type PublicCatalogEligibilityInput = {
  name: string;
  category?: string | null;
  classificationStatus?: string | null;
};

const PENDING_CATEGORY_RE = /^(pendiente|pending|sin clasificar|sin categor[ií]a)/i;

/** Principios activos de antibióticos/AINE de uso Rx inequívoco. */
const RX_ACTIVE_RE =
  /(fus[ií]dic|mupirocina|amoxicilina|azitromicina|claritromicina|ciprofloxacino|levofloxacino|clindamicina|eritromicina|gentamicina|neomicina|bacitracina|metronidazol|prednisona|prednicarbato|betametasona|clobetasol|hidrocortisona\s+\d)/i;

/** AINE/analgésico con dosis explícita (p. ej. «Ibuprofeno 600 mg»). */
const DOSED_OTC_ACTIVE_RE =
  /\b(ibuprofeno|paracetamol|naproxeno|diclofenaco|ketoprofeno|dexketoprofeno|metamizol|omeprazol)\s+\d/i;

/** Pauta farmacéutica «20 mg/g» + forma (crema, pomada, colirio...). */
const STRENGTH_PER_UNIT_RE = /\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|ui)\s*\/\s*(?:g|ml)\b/i;
const PHARMA_FORM_RE =
  /\b(crema|pomada|gel|colirio|jarabe|suspensi[oó]n|comprimidos?|c[aá]psulas?|inyectable|solucion|soluci[oó]n|gotas)\b/i;

/**
 * Genéricos de medicamento (EFG) en nombre comercial español.
 * Caso Aurelia: «ALOCARE EFG 1 mg 28 COMPRIMIDOS» no encaja en mg/g.
 */
const EFG_MEDICINE_RE = /\bEFG\b/i;

/**
 * Dosis oral sólida «1 mg … COMPRIMIDOS / CÁPSULAS» (sin exigir /g o /ml).
 */
const ORAL_SOLID_DOSE_RE =
  /\b\d+(?:[.,]\d+)?\s*mg\b/i;
const ORAL_SOLID_FORM_RE =
  /\b(comprimidos?|c[aá]psulas?|bucodispersables?)\b/i;

function norm(value: string | null | undefined): string {
  return (value ?? '').trim();
}

export function isPendingCategory(category: string | null | undefined): boolean {
  const c = norm(category);
  return c === '' || PENDING_CATEGORY_RE.test(c);
}

/** Heurística fuerte de nombre típica de medicamento con receta. */
export function nameLooksLikeRxMedicine(name: string | null | undefined): boolean {
  const n = norm(name);
  if (!n) return false;
  if (RX_ACTIVE_RE.test(n)) return true;
  if (DOSED_OTC_ACTIVE_RE.test(n)) return true;
  if (EFG_MEDICINE_RE.test(n)) return true;
  if (STRENGTH_PER_UNIT_RE.test(n) && PHARMA_FORM_RE.test(n)) return true;
  if (ORAL_SOLID_DOSE_RE.test(n) && ORAL_SOLID_FORM_RE.test(n)) return true;
  return false;
}

/**
 * true = el producto NO debe mostrarse ni poder solicitarse por el QR público.
 */
export function isProductExcludedFromPublicCatalog(
  product: PublicCatalogEligibilityInput
): boolean {
  const status = norm(product.classificationStatus).toLowerCase();
  if (status === 'excluded_medicine') return true;
  if (status === 'pending_classification' && isPendingCategory(product.category)) {
    return true;
  }
  // Categoría explícitamente «pendiente» (no vacía) también es elegibilidad desconocida.
  const cat = norm(product.category);
  if (cat !== '' && PENDING_CATEGORY_RE.test(cat)) return true;
  return nameLooksLikeRxMedicine(product.name);
}
