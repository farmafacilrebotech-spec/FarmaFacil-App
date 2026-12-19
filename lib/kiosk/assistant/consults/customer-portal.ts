import { createClient } from '@/lib/supabase/server';
import { getCustomerProfile } from '@/lib/customer/queries';
import { sanitizeConsultClientMessage } from '@/lib/kiosk/assistant/consults/sanitize';
import {
  deriveConsultStatus,
  mapConsultMessageRow,
  mapConsultSummaryRow,
  type PharmacistConsultMessage,
  type PharmacistConsultStatus,
  type PharmacistConsultSummary,
} from '@/lib/kiosk/assistant/consults/types';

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
    consults: rows.map((r) =>
      mapConsultSummaryRow(r as Record<string, unknown>)
    ),
  };
}

function mapActionError(
  status: string
): { ok: false; error: string } | null {
  if (status === 'unauthorized') {
    return { ok: false, error: 'Inicia sesión para continuar.' };
  }
  if (status === 'not_found') {
    return { ok: false, error: 'Consulta no encontrada.' };
  }
  if (status === 'already_resolved') {
    return { ok: false, error: 'La consulta está finalizada. Reábrela para continuar.' };
  }
  if (status === 'expired') {
    return { ok: false, error: 'Esta consulta ha caducado.' };
  }
  if (status === 'retained_expired') {
    return { ok: false, error: 'La consulta ha superado el periodo de retención.' };
  }
  if (status === 'reply_required') {
    return {
      ok: false,
      error: 'Aún no hay respuesta del farmacéutico para finalizar.',
    };
  }
  if (status === 'rate_limited') {
    return { ok: false, error: 'Demasiados mensajes. Espera un momento.' };
  }
  if (status === 'invalid_message') {
    return { ok: false, error: 'Mensaje no válido.' };
  }
  return null;
}

export async function appendCustomerPharmacistConsultMessage(input: {
  publicId: string;
  consultId: string;
  message: string;
}): Promise<
  | { ok: true; status: PharmacistConsultStatus }
  | { ok: false; error: string; requiresAccount?: boolean }
> {
  const customer = await getCustomerProfile();
  if (!customer.ok) {
    return {
      ok: false,
      error: 'Inicia sesión para continuar la conversación.',
      requiresAccount: true,
    };
  }

  const cleaned = sanitizeConsultClientMessage(input.message);
  if (!cleaned.ok) {
    return {
      ok: false,
      error:
        cleaned.reason === 'looks_like_pii'
          ? 'No incluyas teléfono, email ni datos identificativos.'
          : cleaned.reason === 'too_long'
            ? 'El mensaje es demasiado largo.'
            : 'Escribe un mensaje antes de enviarlo.',
    };
  }

  if (!/^[0-9a-f-]{36}$/i.test(input.consultId)) {
    return { ok: false, error: 'Consulta no válida.' };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_append_consult_message_v1',
    {
      p_public_id: input.publicId.trim().toLowerCase(),
      p_consult_id: input.consultId,
      p_message: cleaned.text,
    }
  );

  if (error) {
    console.error('[assistant-consults] portal append', error.code);
    return { ok: false, error: 'No se ha podido enviar el mensaje.' };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status) : '';
  if (status === 'ok') {
    return {
      ok: true,
      status: String(payload!.consult_status) as PharmacistConsultStatus,
    };
  }
  const mapped = mapActionError(status);
  return mapped ?? { ok: false, error: 'No se ha podido enviar el mensaje.' };
}

export async function getCustomerPharmacistConsultThread(input: {
  publicId: string;
  consultId: string;
  markRead?: boolean;
}): Promise<
  | {
      ok: true;
      consult: {
        id: string;
        displayCode: string;
        status: PharmacistConsultStatus;
      };
      messages: PharmacistConsultMessage[];
    }
  | { ok: false; error: string; requiresAccount?: boolean }
> {
  const customer = await getCustomerProfile();
  if (!customer.ok) {
    return {
      ok: false,
      error: 'Inicia sesión para ver la conversación.',
      requiresAccount: true,
    };
  }

  if (!/^[0-9a-f-]{36}$/i.test(input.consultId)) {
    return { ok: false, error: 'Consulta no válida.' };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_get_consult_thread_v1',
    {
      p_public_id: input.publicId.trim().toLowerCase(),
      p_consult_id: input.consultId,
      p_mark_read: input.markRead !== false,
    }
  );

  if (error) {
    console.error('[assistant-consults] portal thread', error.code);
    return { ok: false, error: 'No se ha podido cargar la conversación.' };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status) : '';
  if (status !== 'ok') {
    const mapped = mapActionError(status);
    return mapped ?? { ok: false, error: 'No se ha podido cargar la conversación.' };
  }

  const consultRaw =
    payload!.consult && typeof payload!.consult === 'object'
      ? (payload!.consult as Record<string, unknown>)
      : {};
  const rows = Array.isArray(payload!.messages) ? payload!.messages : [];
  const messages = rows.map((r) =>
    mapConsultMessageRow(r as Record<string, unknown>)
  );
  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;

  return {
    ok: true,
    consult: {
      id: String(consultRaw.id ?? input.consultId),
      displayCode: String(consultRaw.display_code ?? ''),
      status: deriveConsultStatus({
        status:
          consultRaw.consult_status == null
            ? null
            : String(consultRaw.consult_status),
        lastAuthorRole: lastMsg?.authorRole ?? null,
      }),
    },
    messages,
  };
}

export async function resolveCustomerPharmacistConsult(input: {
  publicId: string;
  consultId: string;
}): Promise<
  | { ok: true; status: PharmacistConsultStatus; unchanged: boolean }
  | { ok: false; error: string }
> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_resolve_consult_v1',
    {
      p_public_id: input.publicId.trim().toLowerCase(),
      p_consult_id: input.consultId,
    }
  );
  if (error) {
    return { ok: false, error: 'No se ha podido finalizar la consulta.' };
  }
  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status) : '';
  if (status === 'ok') {
    return {
      ok: true,
      status: String(payload!.consult_status) as PharmacistConsultStatus,
      unchanged: payload!.unchanged === true,
    };
  }
  const mapped = mapActionError(status);
  return mapped ?? { ok: false, error: 'No se ha podido finalizar la consulta.' };
}

export async function reopenCustomerPharmacistConsult(input: {
  publicId: string;
  consultId: string;
}): Promise<
  | { ok: true; status: PharmacistConsultStatus; unchanged: boolean }
  | { ok: false; error: string }
> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_reopen_consult_v1',
    {
      p_public_id: input.publicId.trim().toLowerCase(),
      p_consult_id: input.consultId,
    }
  );
  if (error) {
    return { ok: false, error: 'No se ha podido reabrir la consulta.' };
  }
  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status) : '';
  if (status === 'ok') {
    return {
      ok: true,
      status: String(payload!.consult_status) as PharmacistConsultStatus,
      unchanged: payload!.unchanged === true,
    };
  }
  const mapped = mapActionError(status);
  return mapped ?? { ok: false, error: 'No se ha podido reabrir la consulta.' };
}
