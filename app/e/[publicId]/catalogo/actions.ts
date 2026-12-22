'use server';

import { createPublicCatalogRequest } from '@/lib/kiosk/public-catalog-request';
import {
  listPublicCatalog,
  type PublicCatalogItem,
} from '@/lib/kiosk/public-catalog';
import { PUBLIC_CATALOG_MAX_LIMIT } from '@/lib/kiosk/public-catalog-limits';
import type { CreatePublicCatalogRequestResult } from '@/lib/kiosk/public-catalog-request';

export type SubmitPublicCatalogRequestInput = {
  publicId: string;
  clientRequestId: string;
  lines: Array<{ productId: string; quantity: number; name?: string }>;
  customerName: string;
  customerPhone: string;
  privacyAccepted: boolean;
  customerNote?: string;
  /** Opt-in vínculo cuenta (RPC). false = invitado aunque haya sesión. */
  linkToCustomer?: boolean;
  originSurface?: 'qr_catalog' | 'customer_app' | 'other';
  originDeviceClass?: 'mobile' | 'desktop' | 'other' | 'unknown';
};

/**
 * Server action: solicitud pública QR.
 * No acepta pharmacy_id ni customer_profile_id del cliente.
 */
export async function submitPublicCatalogRequestAction(
  input: SubmitPublicCatalogRequestInput
): Promise<CreatePublicCatalogRequestResult> {
  return createPublicCatalogRequest({
    publicId: input.publicId,
    clientRequestId: input.clientRequestId,
    lines: input.lines,
    contact: {
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      privacyAccepted: input.privacyAccepted,
      customerNote: input.customerNote ?? null,
    },
    linkToCustomer: input.linkToCustomer === true,
    originSurface: input.originSurface,
    originDeviceClass: input.originDeviceClass,
  });
}

export type SearchPublicCatalogInput = {
  q?: string;
  limit?: number;
  offset?: number;
};

export type SearchPublicCatalogActionResult =
  | {
      ok: true;
      items: PublicCatalogItem[];
      hasMore: boolean;
      nextOffset: number;
    }
  | { ok: false; message: string };

/**
 * Server action: búsqueda/paginación del catálogo público (nombre, marca, SKU, EAN,
 * código nacional en el RPC 126). No autentica; no acepta pharmacy_id.
 * Sin PII ni logs del texto buscado.
 */
export async function searchPublicCatalogAction(
  publicId: string,
  input: SearchPublicCatalogInput = {}
): Promise<SearchPublicCatalogActionResult> {
  const q = typeof input.q === 'string' ? input.q.trim().slice(0, 120) : '';
  const offset =
    typeof input.offset === 'number' && Number.isFinite(input.offset)
      ? Math.max(0, Math.min(Math.floor(input.offset), 10_000))
      : 0;
  const limit =
    typeof input.limit === 'number' && Number.isFinite(input.limit)
      ? Math.max(1, Math.min(Math.floor(input.limit), PUBLIC_CATALOG_MAX_LIMIT))
      : undefined;

  const result = await listPublicCatalog({
    publicId: String(publicId ?? '').trim().toLowerCase(),
    query: q || undefined,
    limit,
    offset,
  });
  if (!result.ok) {
    return { ok: false, message: result.message };
  }
  return {
    ok: true,
    items: result.items,
    hasMore: result.hasMore,
    nextOffset: result.nextOffset,
  };
}
