/**
 * Rutas del historial de catálogo.
 * El panel farmacia vive en /f/{id}; SuperAdmin consulta el catálogo
 * embebido en /farmacias/{id}?tab=catalogo y no puede entrar al tenant
 * sin membership.
 */

export type CatalogHistorySurface = 'tenant' | 'platform';

export type CatalogHistoryHrefOptions = {
  tab?: 'all' | 'individual' | 'imports';
  job?: string;
  ret?: string;
};

export function catalogHistorySurfaceFromCatalogVariant(
  variant: 'page' | 'embedded'
): CatalogHistorySurface {
  return variant === 'embedded' ? 'platform' : 'tenant';
}

export function catalogHistoryHref(
  pharmacyId: string,
  surface: CatalogHistorySurface,
  options?: CatalogHistoryHrefOptions
): string {
  const params = new URLSearchParams();
  if (options?.tab && options.tab !== 'all') params.set('tab', options.tab);
  if (options?.job) params.set('job', options.job);
  if (options?.ret) params.set('ret', options.ret);
  const query = params.toString();
  const path =
    surface === 'platform'
      ? `/farmacias/${pharmacyId}/catalogo/historial`
      : `/f/${pharmacyId}/catalogo/historial`;
  return query ? `${path}?${query}` : path;
}

export function catalogHistoryBackHref(
  pharmacyId: string,
  surface: CatalogHistorySurface,
  returnQuery = ''
): string {
  if (surface === 'platform') {
    return `/farmacias/${pharmacyId}?tab=catalogo`;
  }
  return returnQuery
    ? `/f/${pharmacyId}/catalogo?${returnQuery}`
    : `/f/${pharmacyId}/catalogo`;
}
