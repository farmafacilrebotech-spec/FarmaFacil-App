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
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  }): Promise<AssistantCatalogPortSearchResult>;
};

export function formatAssistantCatalogPortForPrompt(
  products: AssistantCatalogPortProduct[]
): string {
  if (products.length === 0) {
    return [
      'Búsqueda de catálogo: sin coincidencias autorizadas.',
      'Las tarjetas no se muestran.',
      'No inventes productos, precios ni disponibilidad.',
      'No enumeres productos. No uses listas, asteriscos ni Markdown.',
    ].join('\n');
  }
  return [
    `Búsqueda de catálogo: ${products.length} coincidencia(s) autorizada(s).`,
    'Las tarjetas de producto se muestran al cliente a partir de este mismo conjunto.',
    'Conversa de forma breve. No enumeres nombres comerciales, precios ni formatos.',
    'No uses listas numeradas, asteriscos ni Markdown.',
    'No inventes PVP, stock, características ni plazos.',
  ].join('\n');
}
