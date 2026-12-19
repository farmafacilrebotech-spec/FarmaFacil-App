import { createClient } from '@/lib/supabase/server';
import {
  DEFAULT_ASSISTANT_NAME,
  resolveAssistantWelcomeMessage,
  type AssistantFaqItem,
} from '@/lib/kiosk/assistant/settings-input';
import type { AssistantRuntimeContext } from '@/lib/kiosk/assistant/runtime';
import { customerAssistantAvailabilityMessage } from '@/lib/assistant/customer-availability';
import {
  isPersonalizedAssistantMode,
  parseAssistantRuntimeMode,
} from '@/lib/kiosk/assistant/personalized-mode';

export type CustomerAssistantRuntimeFailure =
  | {
      ok: false;
      code:
        | 'entrypoint_invalid'
        | 'module_disabled'
        | 'trial_expired'
        | 'limit_exceeded'
        | 'rpc_missing'
        | 'rpc_error'
        | 'feature_disabled';
      message: string;
      requestCount?: number;
      monthlyRequestLimit?: number;
    }
  | {
      ok: true;
      context: Omit<AssistantRuntimeContext, 'deviceId'> & {
        deviceId: string;
        publicId: string;
        pharmacyName: string;
      };
    };

function parseFaqs(raw: unknown): AssistantFaqItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const question = String(
        (item as { question?: unknown }).question ?? ''
      ).trim();
      const answer = String((item as { answer?: unknown }).answer ?? '').trim();
      if (!question || !answer) return null;
      return { question, answer };
    })
    .filter((x): x is AssistantFaqItem => x != null)
    .slice(0, 20);
}

function parseSettings(raw: unknown) {
  const s = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    assistantName: String(s.assistant_name ?? DEFAULT_ASSISTANT_NAME),
    welcomeMessage: resolveAssistantWelcomeMessage(
      s.welcome_message as string | null | undefined
    ),
    customInstructions: String(s.custom_instructions ?? ''),
    faqs: parseFaqs(s.faqs),
    servicesInfo: String(s.services_info ?? ''),
    hoursInfo: String(s.hours_info ?? ''),
  };
}

function parseOk(
  payload: Record<string, unknown>,
  publicId: string
): Extract<CustomerAssistantRuntimeFailure, { ok: true }>['context'] | null {
  const pharmacyId = String(payload.pharmacy_id ?? '');
  const pharmacyName = String(payload.pharmacy_name ?? 'Tu farmacia');
  const mode = parseAssistantRuntimeMode(payload.mode);
  if (!pharmacyId) return null;
  const settings = parseSettings(payload.settings);
  if (!isPersonalizedAssistantMode(mode)) {
    settings.customInstructions = '';
    settings.faqs = [];
    settings.servicesInfo = '';
    settings.hoursInfo = '';
    settings.welcomeMessage = '';
  }
  return {
    pharmacyId,
    deviceId: `customer_portal:${publicId}`,
    publicId,
    pharmacyName,
    mode,
    catalogAccess:
      isPersonalizedAssistantMode(mode) && payload.catalog_access === true,
    pharmacistConsultEnabled:
      isPersonalizedAssistantMode(mode) &&
      payload.pharmacist_consult_enabled === true,
    monthlyRequestLimit: Number(payload.monthly_request_limit) || 0,
    requestCount: Number(payload.request_count) || 0,
    periodYm: String(payload.period_ym ?? ''),
    settings,
  };
}

function mapFailure(
  status: string,
  payload: Record<string, unknown>
): Extract<CustomerAssistantRuntimeFailure, { ok: false }> {
  if (status === 'module_disabled') {
    return {
      ok: false,
      code: 'module_disabled',
      message: customerAssistantAvailabilityMessage('module_disabled'),
    };
  }
  if (status === 'trial_expired') {
    return {
      ok: false,
      code: 'trial_expired',
      message: customerAssistantAvailabilityMessage('trial_expired'),
    };
  }
  if (status === 'limit_exceeded') {
    return {
      ok: false,
      code: 'limit_exceeded',
      message: customerAssistantAvailabilityMessage('limit_exceeded'),
      requestCount: Number(payload.request_count) || undefined,
      monthlyRequestLimit: Number(payload.monthly_request_limit) || undefined,
    };
  }
  if (status === 'inactive' || status === 'not_found') {
    return {
      ok: false,
      code: 'entrypoint_invalid',
      message: 'Este código de farmacia no está disponible.',
    };
  }
  return {
    ok: false,
    code: 'rpc_error',
    message: customerAssistantAvailabilityMessage('rpc_error'),
  };
}

function isMissingRpc(message: string): boolean {
  return /does not exist|42883|function .* not found/i.test(message);
}

/**
 * Estado sin consumir cuota (UI /e).
 * Requiere mig. 119 (`ff_customer_assistant_runtime_status_v1`).
 */
export async function loadCustomerAssistantRuntimeStatus(
  publicId: string
): Promise<CustomerAssistantRuntimeFailure> {
  const id = publicId.trim().toLowerCase();
  if (!id) {
    return {
      ok: false,
      code: 'entrypoint_invalid',
      message: 'Código de farmacia no válido.',
    };
  }

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_runtime_status_v1',
    { p_public_id: id }
  );

  if (error) {
    if (isMissingRpc(error.message)) {
      return {
        ok: false,
        code: 'rpc_missing',
        message:
          customerAssistantAvailabilityMessage('rpc_missing'),
      };
    }
    console.error('[assistant/customer] runtime status', error.message);
    return {
      ok: false,
      code: 'rpc_error',
      message: customerAssistantAvailabilityMessage('rpc_error'),
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const status = String(payload.status ?? '');
  if (status === 'ok') {
    const context = parseOk(payload, id);
    if (!context) {
      return {
        ok: false,
        code: 'rpc_error',
        message: 'Respuesta de estado incompleta.',
      };
    }
    return { ok: true, context };
  }
  return mapFailure(status, payload);
}

export async function beginCustomerAssistantTurn(
  publicId: string
): Promise<CustomerAssistantRuntimeFailure> {
  const id = publicId.trim().toLowerCase();
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_customer_assistant_begin_turn_v1',
    { p_public_id: id, p_channel: 'customer_portal' }
  );

  if (error) {
    if (isMissingRpc(error.message)) {
      return {
        ok: false,
        code: 'rpc_missing',
        message:
          customerAssistantAvailabilityMessage('rpc_missing'),
      };
    }
    console.error('[assistant/customer] begin turn', error.message);
    return {
      ok: false,
      code: 'rpc_error',
      message: customerAssistantAvailabilityMessage('rpc_error'),
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  const status = String(payload.status ?? '');
  if (status === 'ok') {
    const context = parseOk(payload, id);
    if (!context) {
      return {
        ok: false,
        code: 'rpc_error',
        message: 'Respuesta de reserva incompleta.',
      };
    }
    return { ok: true, context };
  }
  return mapFailure(status, payload);
}

export async function releaseCustomerAssistantTurn(
  publicId: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('ff_customer_assistant_release_turn_v1', {
    p_public_id: publicId.trim().toLowerCase(),
    p_channel: 'customer_portal',
  });
  if (error && !isMissingRpc(error.message)) {
    console.error('[assistant/customer] release turn', error.message);
  }
}

export async function finalizeCustomerAssistantTurn(input: {
  publicId: string;
  promptTokens: number;
  completionTokens: number;
  estimatedCostCents: number;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc(
    'ff_customer_assistant_finalize_turn_v1',
    {
      p_public_id: input.publicId.trim().toLowerCase(),
      p_channel: 'customer_portal',
      p_prompt_tokens: Math.max(0, Math.floor(input.promptTokens)),
      p_completion_tokens: Math.max(0, Math.floor(input.completionTokens)),
      p_estimated_cost_cents: Math.max(0, input.estimatedCostCents),
    }
  );
  if (error && !isMissingRpc(error.message)) {
    console.error('[assistant/customer] finalize turn', error.message);
  }
}
