import { listPublicCatalog } from '@/lib/kiosk/public-catalog';
import {
  extractCatalogSearchQueries,
  isProductSeekingMessage,
} from '@/lib/kiosk/assistant/product-intent';
import { searchDemoCatalog } from '@/lib/kiosk/assistant/demo-catalog';
import type {
  AssistantCatalogPort,
  AssistantCatalogPortSearchResult,
} from '@/lib/assistant/catalog-port';

/**
 * Catálogo del área cliente `/e` vía RPC público (sin sesión kiosko).
 * Sin precios ni stock inventados — alineado con listPublicCatalog.
 */
export function createPublicQrCatalogPort(publicId: string): AssistantCatalogPort {
  return {
    source: 'public-qr',
    async searchForAssistant(input): Promise<AssistantCatalogPortSearchResult> {
      const sought = isProductSeekingMessage(input.userMessage);
      if (!sought) {
        return { sought: false, queries: [], products: [] };
      }
      const queries = extractCatalogSearchQueries(input.userMessage);
      const limit = input.limit ?? 6;

      if (input.mode === 'demo' || !input.catalogAccess) {
        const items = searchDemoCatalog({ queries, limit });
        return {
          sought: true,
          queries,
          products: items.map((p) => ({
            ...p,
            canAddToCart: false,
          })),
        };
      }

      const byId = new Map<
        string,
        AssistantCatalogPortSearchResult['products'][number]
      >();
      const searchQueries = queries.length > 0 ? queries : [''];
      for (const q of searchQueries.slice(0, 2)) {
        const listed = await listPublicCatalog({
          publicId,
          query: q || undefined,
          limit: Math.max(limit, 12),
        });
        if (!listed.ok) continue;
        for (const item of listed.items) {
          if (!item.id || byId.has(item.id)) continue;
          byId.set(item.id, {
            id: item.id,
            name: item.name,
            brand: item.brand,
            price: null,
            stock: null,
            available: item.requestable,
            canAddToCart: false,
            category: item.category,
          });
          if (byId.size >= limit) break;
        }
        if (byId.size >= limit) break;
      }

      return {
        sought: true,
        queries,
        products: Array.from(byId.values()).slice(0, limit),
      };
    },
  };
}
