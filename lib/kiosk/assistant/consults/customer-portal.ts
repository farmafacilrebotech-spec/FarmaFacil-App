import { createClient } from '@/lib/supabase/server';
import { getCustomerProfile } from '@/lib/customer/queries';
import { sanitizeConsultClientMessage } from '@/lib/kiosk/assistant/consults/sanitize';
import type {
  PharmacistConsultStatus,
  PharmacistConsultSummary,
} from '@/lib/kiosk/assistant/consults/types';

function mapConsult(row: Record<string, unknown>): PharmacistConsultSummary {
  return {
    id: String(row.id),
    pharmacyId: String(row.pharmacy_id),
    channel: 'customer_portal',
    displayCode: String(row.display_code),
    clientMessage: String(row.client_message),
    status: String(row.status) as PharmacistConsultStatus,
    pharmacistReply:
      row.pharmacist_reply == null ? null : String(row.pharmacist_reply),
    answeredAt: row.answered_at == null ? null : String(row.answered_at),
    resolvedAt: row.resolved_at == null ? null : String(row.resolved_at),
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export type CreateCustomerConsultResult =
  | {
      ok: true;
      consult: {
        id: string;
        displayCode: string;
        status: PharmacistConsultStatus;
        expiresAt: string;
      };
      idempotent: boolean;
    }
  | {
      ok: false;
      code:
        | 'unauthorized'
        | 'consults_disabled'
        | 'invalid_message'
        | 'looks_like_pii'
        | 'rate_limited'
        | 'entrypoint_invalid'
        | 'error';
      message: string;
      requiresAccount?: boolean;
    };

export async function createCustomerPharmacistConsult(input: {
  publicId: string;
  message: string;
  clientRequestId: string;
}): Promise<CreateCustomerConsultResult> {
  const customer = await getCustomerProfile();
  if (!customer.ok) {
    return {
      ok: false,
      code: 'unauthorized',
      message:
        'Inicia sesión en Mi cuenta para enviar una consulta al farmacéutico.',
      requiresAccount: true,
    };
  }

  const cleaned = sanitizeConsultClientMessage(input.message);
  if (!cleaned.ok) {
    if (cleaned.reason === 'looks_like_pii') {
      return {
        ok: false,
        code: 'looks_like_pii',
        message:
          'No incluyas teléfono, email ni datos identificativos. Describe tu duda de forma general.',
      };
    }
    return {
      ok: false,
      code: 'invalid_message',
      message:
        cleaned.reason === 'too_long'
          ? 'El mensaje es demasiado largo. Resúmelo un poco.'
          : 'Escribe tu consulta antes de enviarla.',
    };
  }

  const req = String(input.clientRequestId ?? '').trim().slice(0, 128);
  if (!req) {
    return {
      ok: false,
      code: 'invalid_message',
      message: 'No se ha podido enviar la consulta. Inténtalo de nuevo.',
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_create_consult_v1',
    {
      p_public_id: input.publicId.trim().toLowerCase(),
      p_message: cleaned.text,
      p_client_request_id: req,
    }
  );

  if (error) {
    console.error('[assistant-consults] portal create', error.code);
    return {
      ok: false,
      code: 'error',
      message:
        'No se ha podido enviar la consulta. Prueba de nuevo o acude al mostrador.',
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status) : '';

  if (status === 'unauthorized') {
    return {
      ok: false,
      code: 'unauthorized',
      message: 'Inicia sesión en Mi cuenta para continuar.',
      requiresAccount: true,
    };
  }
  if (status === 'consults_disabled') {
    return {
      ok: false,
      code: 'consults_disabled',
      message:
        'La consulta digital no está activa en esta farmacia. Acércate al mostrador.',
    };
  }
  if (status === 'rate_limited') {
    return {
      ok: false,
      code: 'rate_limited',
      message: 'Has enviado demasiadas consultas. Espera un rato o acude al mostrador.',
    };
  }
  if (status === 'not_found' || status === 'inactive') {
    return {
      ok: false,
      code: 'entrypoint_invalid',
      message: 'Este código de farmacia no está disponible.',
    };
  }
  if (status !== 'ok' || !payload?.consult) {
    return {
      ok: false,
      code: 'error',
      message: 'No se ha podido enviar la consulta.',
    };
  }

  const consult = payload.consult as Record<string, unknown>;
  return {
    ok: true,
    idempotent: payload.idempotent === true,
    consult: {
      id: String(consult.id),
      displayCode: String(consult.display_code),
      status: String(consult.consult_status) as PharmacistConsultStatus,
      expiresAt: String(consult.expires_at),
    },
  };
}

export async function listCustomerPharmacistConsults(
  publicId: string
): Promise<
  | { ok: true; consults: PharmacistConsultSummary[] }
  | { ok: false; code: string; message: string; requiresAccount?: boolean }
> {
  const customer = await getCustomerProfile();
  if (!customer.ok) {
    return {
      ok: false,
      code: 'unauthorized',
      message: 'Inicia sesión para ver tus consultas.',
      requiresAccount: true,
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_list_consults_v1',
    {
      p_public_id: publicId.trim().toLowerCase(),
      p_limit: 40,
    }
  );

  if (error) {
    console.error('[assistant-consults] portal list', error.code);
    return {
      ok: false,
      code: 'error',
      message: 'No se han podido cargar tus consultas.',
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (!payload || String(payload.status) !== 'ok') {
    if (String(payload?.status) === 'unauthorized') {
      return {
        ok: false,
        code: 'unauthorized',
        message: 'Inicia sesión para ver tus consultas.',
        requiresAccount: true,
      };
    }
    return {
      ok: false,
      code: 'error',
      message: 'No se han podido cargar tus consultas.',
    };
  }

  const rows = Array.isArray(payload.consults) ? payload.consults : [];
  return {
    ok: true,
    consults: rows.map((r) => mapConsult(r as Record<string, unknown>)),
  };
}
