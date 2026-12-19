import { createClient } from '@/lib/supabase/server';
import { requireOrdersManage } from '@/lib/orders/authz';
import {
  mapConfirmKioskLinePricesPayload,
  type ConfirmKioskLinePricesResult,
} from '@/lib/orders/confirm-kiosk-line-prices-map';
import { validateKioskLinePrices } from '@/lib/orders/order-line-pricing';
import { getPharmacyOrderDetail } from '@/lib/orders/queries';

export type { ConfirmKioskLinePricesResult };
export { mapConfirmKioskLinePricesPayload } from '@/lib/orders/confirm-kiosk-line-prices-map';

/**
 * Valora TODAS las líneas de un pedido kiosko (RPC 106).
 * unitPrice >= 0 (0 = gratis expreso). El total lo calcula el servidor.
 */
export async function confirmKioskLinePrices(input: {
  pharmacyId: string;
  orderId: string;
  lines: Array<{ itemId: string; unitPrice: number }>;
  expectedUpdatedAt?: string | null;
}): Promise<ConfirmKioskLinePricesResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }

  const detail = await getPharmacyOrderDetail(input.pharmacyId, input.orderId);
  if (!detail.ok) {
    return { ok: false, error: detail.error, code: detail.reason ?? 'not_found' };
  }

  if (detail.order.source !== 'kiosk') {
    return {
      ok: false,
      error:
        'Solo se valoran así los pedidos de kiosko. Las solicitudes QR usan su propia valoración.',
      code: 'not_kiosk_order',
    };
  }

  // Revalida forma (todas las líneas, sin duplicados) antes del RPC.
  const drafts: Record<string, string> = {};
  const seen = new Set<string>();
  for (const l of input.lines) {
    if (seen.has(l.itemId) || !Number.isFinite(l.unitPrice)) {
      return {
        ok: false,
        error: 'Revisa los precios de todas las líneas.',
        code: 'invalid_lines',
      };
    }
    seen.add(l.itemId);
    drafts[l.itemId] = String(l.unitPrice);
  }
  const validated = validateKioskLinePrices({
    items: detail.order.items.map((i) => ({
      id: i.id,
      productName: i.productName,
    })),
    drafts,
  });
  if (!validated.ok || validated.lines.length !== input.lines.length) {
    return {
      ok: false,
      error: validated.ok
        ? 'Revisa los precios de todas las líneas.'
        : validated.message,
      code: validated.ok ? 'invalid_lines' : validated.code,
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_confirm_kiosk_order_line_prices_v1',
    {
      p_pharmacy_id: input.pharmacyId,
      p_order_id: input.orderId,
      p_lines: validated.lines.map((l) => ({
        item_id: l.itemId,
        unit_price: l.unitPrice,
      })),
      p_expected_updated_at: input.expectedUpdatedAt ?? null,
    }
  );

  if (error) {
    console.error('[orders] kiosk line prices', error.message);
    if (
      /ff_confirm_kiosk_order_line_prices|does not exist|schema cache/i.test(
        error.message
      )
    ) {
      return {
        ok: false,
        error:
          'La valoración de pedidos kiosko aún no está disponible en esta base de datos (migración 106 pendiente).',
        code: 'rpc_unavailable',
      };
    }
    return {
      ok: false,
      error: 'No se ha podido confirmar la valoración.',
      code: 'network_error',
    };
  }

  return mapConfirmKioskLinePricesPayload(data);
}
