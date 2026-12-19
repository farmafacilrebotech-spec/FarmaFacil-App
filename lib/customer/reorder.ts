/**
 * Reglas de compra recurrente desde Mis compras (sin I/O).
 */

export type ReorderEligibilityStatus =
  | 'ok'
  | 'missing_product'
  | 'missing_pharmacy'
  | 'not_eligible'
  | 'unavailable'
  | 'cart_conflict';

export function reorderBlockedMessage(
  status: ReorderEligibilityStatus,
  reason?: string | null
): string {
  switch (status) {
    case 'missing_product':
      return 'No se puede volver a solicitar este producto (referencia no disponible).';
    case 'missing_pharmacy':
      return 'No se encuentra el acceso a la farmacia de origen.';
    case 'unavailable':
      return 'Este producto no está disponible ahora en el catálogo de la farmacia.';
    case 'not_eligible':
      if (reason === 'excluded_or_medicine') {
        return 'Este producto no se puede solicitar online desde el historial.';
      }
      return 'Este producto ya no forma parte del catálogo elegible.';
    case 'cart_conflict':
      return 'Tienes un carrito activo de otra farmacia. Revísalo o vacíalo antes de añadir productos de otra.';
    default:
      return 'No se ha podido añadir al carrito.';
  }
}

export type ForeignCartCheck = {
  /** publicId del producto que se quiere añadir. */
  targetPublicId: string;
  /** Otros publicIds con líneas en sessionStorage. */
  otherCartsWithLines: string[];
};

export function detectForeignCartConflict(
  input: ForeignCartCheck
): boolean {
  const target = input.targetPublicId.trim().toLowerCase();
  return input.otherCartsWithLines.some(
    (id) => id.trim().toLowerCase() !== target
  );
}
