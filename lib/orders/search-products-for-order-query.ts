/** Helpers puros de la búsqueda de catálogo para modificar pedido. */

export function normalizeProductSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 80);
}

/** Escapa comodines ILIKE; vacío → no buscar. */
export function escapeIlikeFragment(q: string): string {
  return q.replace(/[%_,\\]/g, '');
}
