export type StorageBytes = {
  databaseBytes: number;
  heapBytes: number;
  auxiliaryBytes: number;
  indexBytes: number;
  catalogBytes: number;
};

/**
 * El catálogo es la suma, una sola vez, del cuerpo de cada tabla,
 * de su almacenamiento auxiliar (TOAST) y de sus índices.
 * Esos tres grupos no se vuelven a sumar entre sí ni con el tamaño de la base.
 */
export function storageAddsOnce(input: StorageBytes): string | null {
  const parts = input.heapBytes + input.auxiliaryBytes + input.indexBytes;
  if (parts !== input.catalogBytes) return 'parts_do_not_match_total';
  if (input.catalogBytes > input.databaseBytes) return 'catalog_larger_than_database';
  if (input.heapBytes < 0 || input.auxiliaryBytes < 0 || input.indexBytes < 0) {
    return 'negative_bytes';
  }
  return null;
}

export function formatBytes(bytes: number): string {
  return `${new Intl.NumberFormat('es-ES', { useGrouping: true, maximumFractionDigits: 0 }).format(bytes)} bytes`;
}
