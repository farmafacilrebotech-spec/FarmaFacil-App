import { searchKioskCatalog, type KioskCatalogProduct } from '@/lib/kiosk/catalog';
import { searchDemoCatalog } from '@/lib/kiosk/assistant/demo-catalog';
import {
  extractCatalogSearchQueries,
  extractPriceFilter,
  isAffirmativeFollowUp,
  isProductSeekingMessage,
} from '@/lib/kiosk/assistant/product-intent';
import { canAddKioskProductToCart } from '@/lib/kiosk/catalog-display';
import { formatCatalogHitsForConversation } from '@/lib/kiosk/assistant/commercial-reply';
import type { AssistantChatMessage } from '@/lib/kiosk/assistant/types';

export type AssistantCatalogHit = KioskCatalogProduct & {
  canAddToCart: boolean;
};

export type AssistantCatalogSearchResult = {
  sought: boolean;
  queries: string[];
  products: AssistantCatalogHit[];
  hasMore: boolean;
  askedBudget: boolean;
  followUpYes: boolean;
};

function lastProductQuery(history: AssistantChatMessage[] | undefined): string | null {
  if (!history?.length) return null;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const msg = history[i];
    if (msg.role === 'user' && isProductSeekingMessage(msg.content) && !isAffirmativeFollowUp(msg.content)) {
      return msg.content;
    }
  }
  return null;
}

function applyPriceFilter(
  products: AssistantCatalogHit[],
  filter: { maxPrice?: number; minPrice?: number }
): AssistantCatalogHit[] {
  return products.filter((p) => {
    if (p.price == null) return filter.maxPrice == null && filter.minPrice == null;
    if (filter.maxPrice != null && p.price > filter.maxPrice) return false;
    if (filter.minPrice != null && p.price < filter.minPrice) return false;
    return true;
  });
}

export async function searchAssistantCatalog(input: {
  userMessage: string;
  mode: 'demo' | 'trial_personalized' | 'contracted';
  catalogAccess: boolean;
  pharmacyId: string;
  limit?: number;
  history?: AssistantChatMessage[];
}): Promise<AssistantCatalogSearchResult> {
  const followUpYes = isAffirmativeFollowUp(input.userMessage);
  const price = extractPriceFilter(input.userMessage);
  const askedBudget = price.maxPrice != null || price.minPrice != null;
  const previous = followUpYes || askedBudget ? lastProductQuery(input.history) : null;
  const queryText = previous || input.userMessage;
  const sought =
    followUpYes || askedBudget
      ? Boolean(previous) || isProductSeekingMessage(input.userMessage)
      : isProductSeekingMessage(input.userMessage);

  if (!sought) {
    return {
      sought: false,
      queries: [],
      products: [],
      hasMore: false,
      askedBudget,
      followUpYes,
    };
  }

  const queries = extractCatalogSearchQueries(queryText);
  const limit = input.limit ?? 12;
  const fetchLimit = askedBudget ? 40 : Math.max(limit, 12);

  if (input.mode === 'demo' || !input.catalogAccess) {
    const items = applyPriceFilter(
      searchDemoCatalog({ queries, limit: fetchLimit }).map((p) => ({
        ...p,
        canAddToCart: false,
      })),
      price
    );
    return {
      sought: true,
      queries,
      products: items.slice(0, limit),
      hasMore: items.length > 6,
      askedBudget,
      followUpYes,
    };
  }

  const byId = new Map<string, KioskCatalogProduct>();
  const searchQueries = queries.length > 0 ? queries : [queryText];
  const results = await Promise.all(
    searchQueries.slice(0, 2).map((q) =>
      searchKioskCatalog({
        query: q || undefined,
        limit: fetchLimit,
      })
    )
  );

  for (const result of results) {
    if (!result.ok) {
      if (
        result.code === 'session_missing' ||
        result.code === 'session_invalid' ||
        result.code === 'session_revoked' ||
        result.code === 'commercially_blocked'
      ) {
        return {
          sought: true,
          queries,
          products: [],
          hasMore: false,
          askedBudget,
          followUpYes,
        };
      }
      continue;
    }
    if (result.pharmacyId !== input.pharmacyId) {
      console.error('[assistant] catalog pharmacy mismatch');
      return {
        sought: true,
        queries,
        products: [],
        hasMore: false,
        askedBudget,
        followUpYes,
      };
    }
    for (const item of result.items) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
  }

  const products = applyPriceFilter(
    Array.from(byId.values()).map((p) => ({
      ...p,
      canAddToCart: canAddKioskProductToCart(p),
    })),
    price
  );

  return {
    sought: true,
    queries,
    products: products.slice(0, limit),
    hasMore: products.length > 6,
    askedBudget,
    followUpYes,
  };
}

export function formatCatalogHitsForPrompt(
  products: AssistantCatalogHit[],
  sought = true
): string {
  return formatCatalogHitsForConversation({
    productCount: products.length,
    sought,
  });
}
