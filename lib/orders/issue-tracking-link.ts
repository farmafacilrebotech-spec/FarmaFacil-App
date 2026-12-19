import { requireOrdersManage } from '@/lib/orders/authz';
import {
  generateOrderAccessTokenPlaintext,
  orderAccessPublicUrl,
} from '@/lib/orders/order-access-token';
import { parseRpcPayload } from '@/lib/orders/parse-rpc-payload';
import { createClient } from '@/lib/supabase/server';

export type IssueTrackingLinkResult =
  | {
      ok: true;
      url: string;
      expiresAt: string;
      displayNumber: string;
    }
  | { ok: false; error: string; code?: string };

const ISSUE_ERRORS: Record<string, string> = {
  unauthenticated: 'Debes iniciar sesión.',
  forbidden: 'No tienes permiso para generar el enlace de seguimiento.',
  not_found: 'Pedido no encontrado.',
  order_cancelled: 'El pedido está cancelado.',
  invalid_request: 'No se ha podido generar el enlace.',
};

/**
 * Emite /o/[token] para que la farmacia comparta el seguimiento (pedido ordinario).
 * El plaintext solo vive en esta respuesta.
 */
export async function issuePharmacyOrderTrackingLink(input: {
  pharmacyId: string;
  orderId: string;
}): Promise<IssueTrackingLinkResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }

  const token = generateOrderAccessTokenPlaintext();
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_pharmacy_issue_order_access_token_v1',
    {
      p_pharmacy_id: input.pharmacyId,
      p_order_id: input.orderId,
      p_token_plaintext: token,
    }
  );

  if (error) {
    console.error(
      '[orders] issue tracking link',
      error.message.replace(token, '[redacted]').slice(0, 160)
    );
    if (
      /ff_pharmacy_issue_order_access_token|does not exist|schema cache/i.test(
        error.message
      )
    ) {
      return {
        ok: false,
        error:
          'El enlace de seguimiento aún no está disponible (migración 128).',
        code: 'rpc_unavailable',
      };
    }
    return {
      ok: false,
      error: 'No se ha podido generar el enlace de seguimiento.',
      code: 'network_error',
    };
  }

  const payload = parseRpcPayload(data);
  const status = payload && 'status' in payload ? String(payload.status) : '';
  if (status !== 'ok') {
    return {
      ok: false,
      error: ISSUE_ERRORS[status] ?? 'No se ha podido generar el enlace.',
      code: status || 'unknown',
    };
  }

  return {
    ok: true,
    url: orderAccessPublicUrl(token),
    expiresAt: String(payload!.expires_at ?? ''),
    displayNumber: String(payload!.display_number ?? ''),
  };
}
