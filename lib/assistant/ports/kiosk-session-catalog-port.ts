import {
  formatCatalogHitsForPrompt,
  searchAssistantCatalog,
} from '@/lib/kiosk/assistant/catalog-search';
import type {
  AssistantCatalogPort,
  AssistantCatalogPortSearchResult,
} from '@/lib/assistant/catalog-port';

/**
 * Adaptador del buscador existente (sesión kiosko / DEMO).
 * Fuente de verdad actual del motor; CIMA se enchufará como otro port.
 */
export const kioskSessionCatalogPort: AssistantCatalogPort = {
  source: 'kiosk-session',
  async searchForAssistant(input): Promise<AssistantCatalogPortSearchResult> {
    const result = await searchAssistantCatalog({
      userMessage: input.userMessage,
      mode: input.mode,
      catalogAccess: input.catalogAccess,
      pharmacyId: input.pharmacyId,
      limit: input.limit,
    });
    return {
      sought: result.sought,
      queries: result.queries,
      products: result.products.map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brand,
        price: p.price,
        stock: p.stock,
        available: p.available,
        canAddToCart: p.canAddToCart,
      })),
    };
  },
};

export { formatCatalogHitsForPrompt };
