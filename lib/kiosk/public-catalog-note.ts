/** Quita el texto técnico del aviso superior del catálogo público. */
export function sanitizePublicCatalogNote(
  note: string | null | undefined
): string | null {
  if (!note) return null;
  const cleaned = note
    .replace(/\s*Sin precios ni stock\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}
