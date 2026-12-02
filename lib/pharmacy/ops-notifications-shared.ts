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

/** Polling campana/badge: 30s reduce carga sin perder frescura operativa. */
export const OPS_NOTIFICATION_POLL_MS = 30_000;
