import { createClient } from '@/lib/supabase/server';
import { requireConsultsView } from '@/lib/kiosk/assistant/consults/authz';
import {
  deriveConsultStatus,
  mapConsultMessageRow,
  mapConsultSummaryRow,
  type PharmacistConsultMessage,
  type PharmacistConsultStatus,
  type PharmacistConsultSummary,
} from '@/lib/kiosk/assistant/consults/types';

export async function listPharmacyAssistantConsults(
  pharmacyId: string,
  options?: { status?: PharmacistConsultStatus | 'all'; limit?: number }
): Promise<
  | { ok: true; consults: PharmacistConsultSummary[] }
  | { ok: false; error: string }
> {
  const auth = await requireConsultsView(pharmacyId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_pharmacy_assistant_list_consults_v1',
    {
      p_pharmacy_id: pharmacyId,
      p_status:
        !options?.status || options.status === 'all' ? null : options.status,
      p_limit: options?.limit ?? 50,
    }
  );

  if (error) {
    console.error('[assistant-consults] list', error.message);
    return { ok: false, error: 'No se han podido cargar las consultas.' };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (!payload || String(payload.status) !== 'ok') {
    if (String(payload?.status) === 'forbidden') {
      return { ok: false, error: 'No tienes permiso para ver estas consultas.' };
    }
    return { ok: false, error: 'No se han podido cargar las consultas.' };
  }

  const rows = Array.isArray(payload.consults) ? payload.consults : [];
  return {
    ok: true,
    consults: rows.map((r) => mapConsultSummaryRow(r as Record<string, unknown>)),
  };
}

export async function getPharmacyAssistantPendingConsultCount(
  pharmacyId: string
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const auth = await requireConsultsView(pharmacyId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_pharmacy_assistant_pending_consult_count_v1',
    { p_pharmacy_id: pharmacyId }
  );

  if (error) {
    console.error('[assistant-consults] pending count', error.message);
    return { ok: false, error: 'No se ha podido obtener el contador.' };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (!payload || String(payload.status) !== 'ok') {
    return { ok: false, error: 'No se ha podido obtener el contador.' };
  }

  return {
    ok: true,
    count: Math.max(0, Number(payload.pending_count) || 0),
  };
}

export async function getPharmacyAssistantConsultThread(
  pharmacyId: string,
  consultId: string,
  options?: { markRead?: boolean }
): Promise<
  | {
      ok: true;
      consult: {
        id: string;
        displayCode: string;
        status: PharmacistConsultStatus;
        channel: string;
      };
      messages: PharmacistConsultMessage[];
    }
  | { ok: false; error: string }
> {
  const auth = await requireConsultsView(pharmacyId);
  if (!auth.ok) return { ok: false, error: auth.error };

  if (!/^[0-9a-f-]{36}$/i.test(consultId)) {
    return { ok: false, error: 'Consulta no válida.' };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_pharmacy_assistant_get_consult_thread_v1',
    {
      p_pharmacy_id: pharmacyId,
      p_consult_id: consultId,
      p_mark_read: options?.markRead !== false,
    }
  );

  if (error) {
    console.error('[assistant-consults] thread', error.message);
    return { ok: false, error: 'No se ha podido cargar la conversación.' };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = payload ? String(payload.status) : '';
  if (status !== 'ok') {
    if (status === 'forbidden') {
      return { ok: false, error: 'No tienes permiso para ver esta consulta.' };
    }
    if (status === 'not_found') {
      return { ok: false, error: 'Consulta no encontrada.' };
    }
    return { ok: false, error: 'No se ha podido cargar la conversación.' };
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
      id: String(consultRaw.id ?? consultId),
      displayCode: String(consultRaw.display_code ?? ''),
      status: deriveConsultStatus({
        status:
          consultRaw.consult_status == null
            ? null
            : String(consultRaw.consult_status),
        lastAuthorRole: lastMsg?.authorRole ?? null,
      }),
      channel: String(consultRaw.channel ?? 'customer_portal'),
    },
    messages,
  };
}
