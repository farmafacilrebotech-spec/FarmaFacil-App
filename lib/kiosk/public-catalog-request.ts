import { createClient } from '@/lib/supabase/server';
import {
  mapPublicRequestRpcStatus,
  publicRequestErrorMessage,
  validatePublicCatalogRequestInput,
  type PublicRequestContactInput,
  type PublicRequestErrorCode,
  type PublicRequestLineInput,
} from '@/lib/kiosk/public-catalog-request-validation';
import { nameLooksLikeRxMedicine } from '@/lib/catalog/public-catalog-eligibility';
import { issuePublicQrOrderAccessUrl } from '@/lib/orders/order-access-token';

export type PublicOrderOriginSurface =
  | 'qr_catalog'
  | 'customer_app'
  | 'kiosk'
  | 'counter'
  | 'other';

export type PublicOrderOriginDeviceClass =
  | 'mobile'
  | 'desktop'
  | 'other'
  | 'unknown';

export type CreatePublicCatalogRequestOk = {
  ok: true;
  idempotent: boolean;
  displayNumber: string;
  orderNumber: number;
  pharmacyName: string;
  catalogMode: string;
  totalAmount: number;
  currency: string;
  orderStatus: string;
  paymentStatus: string;
  /** true = no presentar total como precio final ni venta gratuita. */
  pricingPending: boolean;
  /** Pedido asociado a auth.uid() customer|both (RPC 072). */
  linkedToCustomer: boolean;
  /** URL /o/{token} para seguimiento (si la mig. 122 está aplicada). */
  trackingUrl: string | null;
};

export type CreatePublicCatalogRequestResult =
  | CreatePublicCatalogRequestOk
  | { ok: false; code: PublicRequestErrorCode; message: string };

/**
 * Crea una solicitud desde el catálogo público QR.
 * pharmacy_id se resuelve solo en el RPC a partir de publicId.
 * No registra nombre ni teléfono en logs.
 */
export async function createPublicCatalogRequest(input: {
  publicId: string;
  clientRequestId: string;
  lines: PublicRequestLineInput[];
  contact: PublicRequestContactInput;
  /**
   * Opt-in de vínculo a auth.uid() (RPC 072). Nunca envía profile_id.
   * false = pedido invitado aunque haya sesión (dispositivos compartidos).
   */
  linkToCustomer?: boolean;
  originSurface?: PublicOrderOriginSurface;
  originDeviceClass?: PublicOrderOriginDeviceClass;
}): Promise<CreatePublicCatalogRequestResult> {
  const validated = validatePublicCatalogRequestInput(input);
  if (!validated.ok) {
    return validated;
  }

  // Defensa antes del RPC: el cliente anónimo no puede leer pharmacy_products, así
  // que solo se dispone del nombre del carrito (pista). El RPC 126 es la autoridad
  // (classification_status / pending / heurística SQL).
  if (input.lines.some((line) => nameLooksLikeRxMedicine(line.name))) {
    return {
      ok: false,
      code: 'product_not_requestable',
      message: publicRequestErrorMessage('product_not_requestable'),
    };
  }

  const payloadItems = validated.lines.map((line) => ({
    product_id: line.productId,
    quantity: line.quantity,
  }));

  const linkToCustomer = input.linkToCustomer === true;

  const supabase = createClient();
  // Staging puede tener solo la firma 057 (sin p_link_to_customer).
  // PostgREST exige coincidencia exacta de parámetros nombrados (PGRST202):
  // - invitado / sin vínculo → no enviar p_link_to_customer (compatible 057 y 072).
  // - vínculo pedido → enviar true (requiere migración 072).
  const rpcArgs: Record<string, unknown> = {
    p_public_id: validated.publicId,
    p_items: payloadItems,
    p_client_request_id: validated.clientRequestId,
    p_customer_name: validated.customerName,
    p_customer_phone: validated.customerPhone,
    p_privacy_accepted: true,
    p_customer_note: validated.customerNote,
  };
  if (linkToCustomer) {
    rpcArgs.p_link_to_customer = true;
  }

  const { data, error } = await supabase.rpc(
    'ff_public_catalog_create_request_v1',
    rpcArgs
  );

  if (error) {
    // Sin PII (nombre/teléfono) en logs.
    const pgCode =
      typeof error === 'object' && error && 'code' in error
        ? String((error as { code?: string }).code ?? '')
        : '';
    const msg = (error.message ?? '').toLowerCase();
    console.error('[public-catalog-request]', pgCode || 'rpc_error');

    if (
      pgCode === '42883' ||
      pgCode === 'PGRST202' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the function')
    ) {
      return {
        ok: false,
        code: 'unavailable',
        message:
          'Las solicitudes del catálogo aún no están disponibles (falta migración 057/072 o firma RPC).',
      };
    }
    // Contador de pedidos desincronizado / carrera de número (23505 unique_violation).
    if (
      pgCode === '23505' ||
      msg.includes('pharmacy_orders_pharmacy_order_number_uid') ||
      msg.includes('duplicate key')
    ) {
      return {
        ok: false,
        code: 'unavailable',
        message:
          'No se ha podido completar la solicitud por un conflicto temporal. Espera un momento e inténtalo de nuevo.',
      };
    }
    return {
      ok: false,
      code: 'unavailable',
      message: publicRequestErrorMessage('unavailable'),
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status ?? '') : '';

  if (status !== 'ok' || !payload) {
    const code = mapPublicRequestRpcStatus(status || 'unavailable');
    return {
      ok: false,
      code,
      message: publicRequestErrorMessage(code),
    };
  }

  const paymentStatus = String(
    payload.payment_status ?? 'pending_confirmation'
  );
  const pricingPending =
    payload.pricing_pending === true ||
    paymentStatus === 'pending_confirmation';

  // Metadatos de origen (best-effort; no bloquea el pedido).
  if (input.originSurface || input.originDeviceClass) {
    void supabase.rpc('ff_public_qr_set_order_origin_v1', {
      p_public_id: validated.publicId,
      p_client_request_id: validated.clientRequestId,
      p_origin_surface: input.originSurface ?? null,
      p_origin_device_class: input.originDeviceClass ?? null,
    });
  }

  // Token de seguimiento público (best-effort si mig. 122 aplicada).
  let trackingUrl: string | null = null;
  const issued = await issuePublicQrOrderAccessUrl({
    publicId: validated.publicId,
    clientRequestId: validated.clientRequestId,
  });
  if (issued.ok) {
    trackingUrl = issued.url;
  }

  return {
    ok: true,
    idempotent: payload.idempotent === true,
    displayNumber: String(payload.display_number ?? ''),
    orderNumber: Number(payload.order_number ?? 0),
    pharmacyName: String(payload.pharmacy_name ?? ''),
    catalogMode: String(payload.catalog_mode ?? ''),
    totalAmount:
      typeof payload.total_amount === 'string'
        ? Number(payload.total_amount)
        : Number(payload.total_amount ?? 0),
    currency: String(payload.currency ?? 'EUR'),
    orderStatus: String(payload.order_status ?? 'request_pending'),
    paymentStatus,
    pricingPending,
    linkedToCustomer: payload.linked_to_customer === true,
    trackingUrl,
  };
}
