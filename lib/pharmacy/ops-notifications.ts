import { createClient } from '@/lib/supabase/server';
import { requireConsultsView } from '@/lib/kiosk/assistant/consults/authz';
import { getPharmacyAssistantPendingConsultCount } from '@/lib/kiosk/assistant/consults/queries';
import { requireOrdersView } from '@/lib/orders/authz';

export type OpsNotificationKind = 'new_order' | 'new_consult';

export type OpsNotificationItem = {
  id: string;
  kind: OpsNotificationKind;
  title: string;
  subtitle: string;
  href: string;
  createdAt: string;
  /** Aún requiere atención operativa (pedido solicitud / consulta pendiente). */
  actionable: boolean;
};

export type OpsNotificationSnapshot = {
  pendingOrders: number;
  pendingConsults: number;
  items: OpsNotificationItem[];
};

const POLL_LIMIT = 8;

/**
 * Instantánea operativa para campana y badges del panel farmacia.
 * Reutiliza pedidos request_pending + consultas pending. Sin SMS/email/WhatsApp.
 */
export async function getPharmacyOpsNotificationSnapshot(
  pharmacyId: string
): Promise<
  | { ok: true; snapshot: OpsNotificationSnapshot }
  | { ok: false; error: string }
> {
  const [ordersAuth, consultsAuth] = await Promise.all([
    requireOrdersView(pharmacyId),
    requireConsultsView(pharmacyId),
  ]);

  const supabase = createClient();
  let pendingOrders = 0;
  let pendingConsults = 0;
  const items: OpsNotificationItem[] = [];

  if (ordersAuth.ok) {
    const { count, error: countErr } = await supabase
      .from('pharmacy_orders')
      .select('id', { count: 'exact', head: true })
      .eq('pharmacy_id', pharmacyId)
      .eq('status', 'request_pending');
    if (countErr) {
      console.error('[ops-notif] pending orders', countErr.message);
    } else {
      pendingOrders = Math.max(0, count ?? 0);
    }

    const { data: orderRows, error: listErr } = await supabase
      .from('pharmacy_orders')
      .select('id, display_number, created_at, status')
      .eq('pharmacy_id', pharmacyId)
      .eq('status', 'request_pending')
      .order('created_at', { ascending: false })
      .limit(POLL_LIMIT);
    if (listErr) {
      console.error('[ops-notif] list orders', listErr.message);
    } else {
      for (const row of orderRows ?? []) {
        const id = String(row.id);
        const code = String(row.display_number ?? id.slice(0, 8));
        items.push({
          id: `order:${id}`,
          kind: 'new_order',
          title: `Nuevo pedido ${code}`,
          subtitle: 'Solicitud pendiente de atención',
          href: `/f/${pharmacyId}/pedidos?order=${encodeURIComponent(id)}`,
          createdAt: String(row.created_at),
          actionable: true,
        });
      }
    }
  }

  if (consultsAuth.ok) {
    const counted = await getPharmacyAssistantPendingConsultCount(pharmacyId);
    if (counted.ok) pendingConsults = counted.count;

    const { data: consultPayload, error: consultErr } = await supabase.rpc(
      'ff_pharmacy_assistant_list_consults_v1',
      {
        p_pharmacy_id: pharmacyId,
        p_status: 'pending',
        p_limit: POLL_LIMIT,
      }
    );
    if (consultErr) {
      console.error('[ops-notif] list consults', consultErr.message);
    } else {
      const payload =
        consultPayload && typeof consultPayload === 'object'
          ? (consultPayload as Record<string, unknown>)
          : null;
      const rows = Array.isArray(payload?.consults) ? payload!.consults : [];
      for (const raw of rows) {
        const row = raw as Record<string, unknown>;
        const id = String(row.id);
        const code = String(row.display_code ?? id.slice(0, 8));
        items.push({
          id: `consult:${id}`,
          kind: 'new_consult',
          title: `Nueva consulta ${code}`,
          subtitle: 'Pendiente de respuesta',
          href: `/f/${pharmacyId}/consultas`,
          createdAt: String(row.created_at),
          actionable: true,
        });
      }
    }
  }

  if (!ordersAuth.ok && !consultsAuth.ok) {
    return { ok: false, error: 'Sin permiso para avisos operativos.' };
  }

  items.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    ok: true,
    snapshot: {
      pendingOrders,
      pendingConsults,
      items: items.slice(0, 12),
    },
  };
}

export const OPS_NOTIFICATION_POLL_MS = 15_000;
