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
  /**
   * Clave de aviso sonoro (p. ej. consult:{id}:{lastMessageAt}).
   * Permite re-sonar ante un mensaje nuevo en la misma consulta.
   * Si falta, se usa `id`.
   */
  soundKey?: string;
};

export type OpsNotificationSnapshot = {
  pendingOrders: number;
  pendingConsults: number;
  items: OpsNotificationItem[];
};

/** Polling campana/badge: 10s (avisos acústicos más cercanos al evento). */
export const OPS_NOTIFICATION_POLL_MS = 10_000;
