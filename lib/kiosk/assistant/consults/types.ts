export type PharmacistConsultChannel = 'kiosk' | 'customer_portal';

/**
 * Estados de cabecera (compatibles con mig. 046+):
 * - pending   → pendiente de respuesta del farmacéutico
 * - answered  → respondida (conversación abierta)
 * - resolved  → finalizada
 * - expired   → caducada
 */
export type PharmacistConsultStatus =
  | 'pending'
  | 'answered'
  | 'resolved'
  | 'expired';

export type PharmacistConsultAuthorRole = 'customer' | 'pharmacist';

export type PharmacistConsultMessage = {
  id: string;
  authorRole: PharmacistConsultAuthorRole;
  authorName: string;
  body: string;
  createdAt: string;
};

export type PharmacistConsultSummary = {
  id: string;
  pharmacyId: string;
  channel: PharmacistConsultChannel;
  displayCode: string;
  clientMessage: string;
  status: PharmacistConsultStatus;
  pharmacistReply: string | null;
  answeredBy?: string | null;
  answeredByName?: string | null;
  answeredAt: string | null;
  resolvedAt: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
  lastAuthorRole?: PharmacistConsultAuthorRole | null;
  unreadCount?: number;
};

/** TTL entrega kiosko (legado). Portal autenticado: 7 días (mig. 121). */
export const CONSULT_PORTAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type KioskConsultCreated = {
  id: string;
  displayCode: string;
  status: PharmacistConsultStatus;
  expiresAt: string;
};

export type KioskConsultPoll = {
  id: string;
  displayCode: string;
  status: PharmacistConsultStatus;
  reply: string | null;
  expiresAt: string;
  late: boolean;
};

/** Ventana de entrega al kiosko (espejo SQL). */
export const CONSULT_KIOSK_TTL_MS = 2 * 60 * 60 * 1000;
/** Retención dashboard en pruebas (espejo SQL: 7 días). Política definitiva pendiente. */
export const CONSULT_RETENTION_DAYS = 7;
export const CONSULT_CLIENT_MESSAGE_MAX = 500;
export const CONSULT_REPLY_MAX = 2000;
export const CONSULT_KIOSK_POLL_MS = 5_000;
export const CONSULT_DASHBOARD_POLL_MS = 12_000;

export function consultStatusLabel(status: PharmacistConsultStatus): string {
  switch (status) {
    case 'pending':
      return 'Pendiente de respuesta';
    case 'answered':
      return 'Respondida';
    case 'resolved':
      return 'Finalizada';
    case 'expired':
      return 'Caducada';
    default:
      return status;
  }
}

/**
 * Alinea el estado visible con el último autor del hilo.
 * Cliente escribe → Pendiente; farmacéutico responde → Respondida (abierta).
 * resolved / expired no se alteran.
 */
export function deriveConsultStatus(input: {
  status: string | null | undefined;
  lastAuthorRole?: string | null;
}): PharmacistConsultStatus {
  const raw = String(input.status ?? 'pending') as PharmacistConsultStatus;
  if (raw === 'resolved' || raw === 'expired') return raw;
  if (input.lastAuthorRole === 'pharmacist') return 'answered';
  if (input.lastAuthorRole === 'customer') return 'pending';
  if (
    raw === 'pending' ||
    raw === 'answered' ||
    raw === 'resolved' ||
    raw === 'expired'
  ) {
    return raw;
  }
  return 'pending';
}

export function mapConsultSummaryRow(
  row: Record<string, unknown>
): PharmacistConsultSummary {
  const channelRaw = String(row.channel ?? 'kiosk');
  const channel =
    channelRaw === 'customer_portal' ? 'customer_portal' : 'kiosk';
  const lastRoleRaw = row.last_author_role;
  const lastAuthorRole =
    lastRoleRaw === 'customer' || lastRoleRaw === 'pharmacist'
      ? lastRoleRaw
      : null;
  const healedRole =
    lastAuthorRole ??
    (row.pharmacist_reply && String(row.status) === 'pending'
      ? 'pharmacist'
      : null);
  const status = deriveConsultStatus({
    status: row.status == null ? null : String(row.status),
    lastAuthorRole: healedRole,
  });
  return {
    id: String(row.id),
    pharmacyId: String(row.pharmacy_id),
    channel,
    displayCode: String(row.display_code),
    clientMessage: String(row.client_message),
    status,
    pharmacistReply:
      row.pharmacist_reply == null ? null : String(row.pharmacist_reply),
    answeredBy: row.answered_by == null ? null : String(row.answered_by),
    answeredByName:
      row.answered_by_name == null ? null : String(row.answered_by_name),
    answeredAt: row.answered_at == null ? null : String(row.answered_at),
    resolvedAt: row.resolved_at == null ? null : String(row.resolved_at),
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    lastMessageAt:
      row.last_message_at == null ? null : String(row.last_message_at),
    lastMessagePreview:
      row.last_message_preview == null
        ? null
        : String(row.last_message_preview),
    lastAuthorRole,
    unreadCount: Math.max(0, Number(row.unread_count) || 0),
  };
}

export function mapConsultMessageRow(
  row: Record<string, unknown>
): PharmacistConsultMessage {
  const roleRaw = String(row.author_role ?? 'customer');
  return {
    id: String(row.id),
    authorRole: roleRaw === 'pharmacist' ? 'pharmacist' : 'customer',
    authorName: String(row.author_name ?? (roleRaw === 'pharmacist' ? 'Farmacéutico' : 'Cliente')),
    body: String(row.body ?? ''),
    createdAt: String(row.created_at),
  };
}
