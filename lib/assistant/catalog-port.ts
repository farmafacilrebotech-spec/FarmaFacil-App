/**
 * Puerto estable de catálogo para el asistente.
 * Desacopla el motor de IA de la fuente (RPC kiosko, catálogo público QR, futuro CIMA).
 * No inventa precios ni stock.
 */

export type AssistantCatalogPortProduct = {
  id: string;
  name: string;
  brand: string | null;
  /** Null = no inventar PVP. */
  price: number | null;
  /** Null = no inventar stock. */
  stock: number | null;
  available: boolean;
  canAddToCart: boolean;
  category?: string | null;
};

export type AssistantCatalogPortSearchResult = {
  sought: boolean;
  queries: string[];
  products: AssistantCatalogPortProduct[];
};

export type AssistantCatalogPort = {
  /**
   * Identificador de implementación (p. ej. `kiosk-session`, `public-qr`, `cima-v1`).
   * Útil para telemetría y tests; no se envía al modelo.
   */
  readonly source: string;
  searchForAssistant(input: {
    userMessage: string;
    pharmacyId: string;
    mode: 'demo' | 'trial_personalized' | 'contracted';
    catalogAccess: boolean;
    limit?: number;
  }): Promise<AssistantCatalogPortSearchResult>;
};

export function formatAssistantCatalogPortForPrompt(
  products: AssistantCatalogPortProduct[]
): string {
  if (products.length === 0) {
    return [
      'Búsqueda de catálogo: sin coincidencias autorizadas.',
      'No inventes productos, precios ni disponibilidad.',
      'Sugiere confirmar en mostrador o en el catálogo de la farmacia.',
    ].join('\n');
  }
  const lines = products.slice(0, 8).map((p, i) => {
    const bits = [`${i + 1}. ${p.name}`];
    if (p.brand) bits.push(`marca=${p.brand}`);
    if (p.price != null) bits.push(`precio=${p.price}`);
    else bits.push('precio=confirmar en farmacia');
    if (p.stock != null) bits.push(`stock=${p.stock}`);
    else bits.push('stock=no mostrar cifra');
    bits.push(p.available ? 'disponible=sí' : 'disponible=consultar');
    return bits.join(' | ');
  });
  return [
    'Productos del catálogo autorizado (únicos permitidos para citar):',
    ...lines,
    'No menciones productos fuera de esta lista. No inventes PVP ni stock.',
  ].join('\n');
}
