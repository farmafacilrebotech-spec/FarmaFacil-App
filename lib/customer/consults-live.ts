/**
 * Diff de avisos sonoros de consultas (cliente).
 * Emite solo ante mensajes nuevos del farmacéutico (unread / hilo nuevo con unread).
 */

export type CustomerConsultSoundSnapshot = {
  id: string;
  unreadCount: number;
  lastMessageAt?: string | null;
};

export type CustomerConsultSoundAlert = {
  consultId: string;
  unreadDelta: number;
};

/**
 * Detecta incremento de unread respecto al snapshot anterior.
 * Priming (previous null) no emite. Deduplica por consultId.
 */
export function diffCustomerConsultSoundAlerts(input: {
  previous: CustomerConsultSoundSnapshot[] | null;
  next: CustomerConsultSoundSnapshot[];
}): CustomerConsultSoundAlert[] {
  if (!input.previous) return [];
  const prevById = new Map(input.previous.map((c) => [c.id, c]));
  const alerts: CustomerConsultSoundAlert[] = [];

  for (const consult of input.next) {
    const prev = prevById.get(consult.id);
    const nextUnread = Math.max(0, consult.unreadCount || 0);
    if (!prev) {
      if (nextUnread > 0) {
        alerts.push({ consultId: consult.id, unreadDelta: nextUnread });
      }
      continue;
    }
    const prevUnread = Math.max(0, prev.unreadCount || 0);
    if (nextUnread > prevUnread) {
      alerts.push({
        consultId: consult.id,
        unreadDelta: nextUnread - prevUnread,
      });
    }
  }

  return alerts;
}
