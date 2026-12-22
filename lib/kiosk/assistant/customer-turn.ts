import { formatAssistantCatalogPortForPrompt } from '@/lib/assistant/catalog-port';
import { createPublicQrCatalogPort } from '@/lib/assistant/ports/public-qr-catalog-port';
import {
  isCustomerAssistantWebEnabled,
} from '@/lib/assistant/channels';
import {
  formatAutoFaqsForPrompt,
  matchDeterministicAutoFaq,
  matchDeterministicCustomFaq,
} from '@/lib/assistant/auto-faqs';
import { resolvePharmacistConsultEnabled } from '@/lib/kiosk/assistant/pharmacist-consult';
import { isPersonalizedAssistantMode } from '@/lib/kiosk/assistant/personalized-mode';
import { customerAssistantAvailabilityMessage } from '@/lib/assistant/customer-availability';
import { formatPharmacyPublicContextForPrompt } from '@/lib/assistant/pharmacy-public-context';
import { loadPharmacyPublicContext } from '@/lib/assistant/load-pharmacy-public-context';
import { estimateAssistantCostCents } from '@/lib/kiosk/assistant/cost';
import { getAssistantOpenAiConfig } from '@/lib/kiosk/assistant/config';
import {
  normalizeUserMessage,
  sanitizeHistoryForModel,
} from '@/lib/kiosk/assistant/history';
import { callOpenAiChatCompletion } from '@/lib/kiosk/assistant/openai';
import { buildAssistantSystemPrompt } from '@/lib/kiosk/assistant/prompt';
import { checkAssistantRateLimit } from '@/lib/kiosk/assistant/rate-limit';
import {
  beginCustomerAssistantTurn,
  finalizeCustomerAssistantTurn,
  loadCustomerAssistantRuntimeStatus,
  releaseCustomerAssistantTurn,
} from '@/lib/kiosk/assistant/customer-runtime';
import {
  evaluateAssistantSafety,
  resolveConsultPharmacistReply,
} from '@/lib/kiosk/assistant/safety';
import {
  canReserveQuota,
  demoSafePromptSettings,
  resolveQuotaAfterProviderCall,
} from '@/lib/kiosk/assistant/turn-gates';
import type {
  AssistantProductCard,
  AssistantSendResult,
} from '@/lib/kiosk/assistant/types';
import { sanitizeCommercialAssistantReply } from '@/lib/kiosk/assistant/commercial-reply';
import {
  extractPriceFilter,
  isAffirmativeFollowUp,
} from '@/lib/kiosk/assistant/product-intent';
import { getCustomerProfile } from '@/lib/customer/queries';
import { headers } from 'next/headers';

function clientBucketKey(publicId: string): string {
  try {
    const h = headers();
    const fwd = h.get('x-forwarded-for')?.split(',')[0]?.trim();
    const ip = fwd || h.get('x-real-ip') || 'unknown';
    return `ip:${ip}:${publicId}`;
  } catch {
    return `anon:${publicId}`;
  }
}

/**
 * Turno del asistente en canal customer_portal.
 * Reutiliza safety/prompt/openai/cost/gates del motor kiosko.
 * pharmacy_id solo desde publicId (RPC); nunca del cliente.
 */
export async function sendCustomerAssistantMessage(input: {
  publicId: string;
  message: string;
  history?: unknown;
  intent?: 'consult_pharmacist';
}): Promise<AssistantSendResult & { requiresAccount?: boolean }> {
  if (!isCustomerAssistantWebEnabled()) {
    return {
      ok: false,
      code: 'module_disabled',
      message: customerAssistantAvailabilityMessage('feature_disabled'),
    };
  }

  const publicId = input.publicId.trim().toLowerCase();
  if (!publicId) {
    return {
      ok: false,
      code: 'session_invalid',
      message: 'Código de farmacia no válido.',
    };
  }

  const customer = await getCustomerProfile();
  const isAuthenticated = customer.ok;

  if (input.intent === 'consult_pharmacist') {
    if (!isAuthenticated) {
      return {
        ok: false,
        code: 'session_missing',
        message:
          'Inicia sesión en Mi cuenta para enviar una consulta al farmacéutico.',
        requiresAccount: true,
      };
    }
    const runtime = await loadCustomerAssistantRuntimeStatus(publicId);
    const mode =
      runtime.ok && isPersonalizedAssistantMode(runtime.context.mode)
        ? 'contracted'
        : 'demo';
    const pharmacistConsultEnabled = resolvePharmacistConsultEnabled({
      mode,
      entitlementFlag:
        runtime.ok && runtime.context.pharmacistConsultEnabled === true,
    });
    return {
      ok: true,
      reply: resolveConsultPharmacistReply({
        mode,
        pharmacistConsultEnabled,
        channel: 'customer_portal',
      }),
      escalated: true,
      products: [],
    };
  }

  const normalized = normalizeUserMessage(input.message);
  if (!normalized.ok) {
    return {
      ok: false,
      code: normalized.reason === 'too_long' ? 'message_too_long' : 'empty_message',
      message:
        normalized.reason === 'too_long'
          ? 'El mensaje es demasiado largo. Resúmelo un poco, por favor.'
          : 'Escribe un mensaje para continuar.',
    };
  }

  const rate = checkAssistantRateLimit({
    pharmacyId: isAuthenticated ? publicId : `anon:${publicId}`,
    deviceId: isAuthenticated
      ? `cust:${customer.profile.id}`
      : clientBucketKey(publicId),
  });
  if (!rate.allowed) {
    return {
      ok: false,
      code: 'rate_limited',
      message: isAuthenticated
        ? 'Has enviado demasiadas consultas seguidas. Espera unos minutos o acércate al mostrador.'
        : 'Has enviado demasiadas consultas. Espera, inicia sesión o acércate al mostrador.',
    };
  }

  const safety = evaluateAssistantSafety(normalized.text);
  if (safety.action === 'escalate_emergency') {
    return { ok: true, reply: safety.reply, escalated: true, products: [] };
  }
  if (safety.action === 'escalate_pharmacist') {
    return { ok: true, reply: safety.reply, escalated: true, products: [] };
  }

  // Necesitamos pharmacyId: se obtiene en beginTurn; para FAQ determinista
  // resolvemos runtime status (sin consumir cupo) primero.
  const runtimePeek = await loadCustomerAssistantRuntimeStatus(publicId);
  const publicCtx =
    runtimePeek.ok
      ? await loadPharmacyPublicContext(runtimePeek.context.pharmacyId)
      : null;
  if (publicCtx && runtimePeek.ok) {
    const consultOn = resolvePharmacistConsultEnabled({
      mode: runtimePeek.context.mode,
      entitlementFlag: runtimePeek.context.pharmacistConsultEnabled,
    });
    const auto = matchDeterministicAutoFaq(
      normalized.text,
      { ...publicCtx, pharmacistConsultEnabled: consultOn },
      { channel: 'customer_portal', publicId }
    );
    if (auto) {
      return {
        ok: true,
        reply: auto.answer,
        escalated: false,
        products: [],
        actions: auto.actions,
      };
    }
    if (isPersonalizedAssistantMode(runtimePeek.context.mode)) {
      const custom = matchDeterministicCustomFaq(
        normalized.text,
        runtimePeek.context.settings.faqs
      );
      if (custom) {
        return {
          ok: true,
          reply: custom.answer,
          escalated: false,
          products: [],
        };
      }
    }
  }

  const config = getAssistantOpenAiConfig();
  const preReserve = canReserveQuota({
    openAiConfigured: config.ok,
    moduleUsable: true,
    limitExceeded: false,
  });
  if (!preReserve.ok || !config.ok) {
    // Sin modelo: no fingir una respuesta de IA. El fallback queda distinguible.
    return {
      ok: false,
      code: 'config_missing',
      message: customerAssistantAvailabilityMessage('config_missing'),
    };
  }

  const turn = await beginCustomerAssistantTurn(publicId);
  if (!turn.ok) {
    if (turn.code === 'module_disabled' || turn.code === 'limit_exceeded') {
      return { ok: false, code: turn.code, message: turn.message };
    }
    if (turn.code === 'rpc_missing') {
      return { ok: false, code: 'busy', message: turn.message };
    }
    if (turn.code === 'entrypoint_invalid') {
      return { ok: false, code: 'session_invalid', message: turn.message };
    }
    return { ok: false, code: 'busy', message: turn.message };
  }

  const prior = sanitizeHistoryForModel(input.history);
  const catalogPort = createPublicQrCatalogPort(publicId);
  const catalog = await catalogPort.searchForAssistant({
    userMessage: normalized.text,
    pharmacyId: turn.context.pharmacyId,
    mode: turn.context.mode,
    catalogAccess: turn.context.catalogAccess,
    limit: 12,
    history: prior,
  });

  const productCards: AssistantProductCard[] = catalog.products.map((p) => ({
    id: p.id,
    name: p.name,
    brand: p.brand,
    price: p.price,
    stock: p.stock,
    available: p.available,
    canAddToCart: false,
    imageUrl: null,
  }));

  const catalogGrounding = catalog.sought
    ? formatAssistantCatalogPortForPrompt(catalog.products)
    : null;
  const priceFilter = extractPriceFilter(normalized.text);
  const askedBudget = priceFilter.maxPrice != null || priceFilter.minPrice != null;
  const followUpYes = isAffirmativeFollowUp(normalized.text);

  const promptSettings = demoSafePromptSettings({
    mode: turn.context.mode,
    settings: {
      assistantName: turn.context.settings.assistantName,
      customInstructions: turn.context.settings.customInstructions,
      faqs: turn.context.settings.faqs,
      servicesInfo: turn.context.settings.servicesInfo,
      hoursInfo: turn.context.settings.hoursInfo,
    },
  });

  const messages = [
    ...prior,
    { role: 'user' as const, content: normalized.text },
  ];

  const consultOn = resolvePharmacistConsultEnabled({
    mode: turn.context.mode,
    entitlementFlag: turn.context.pharmacistConsultEnabled,
  });
  const ctxForPrompt =
    publicCtx && isPersonalizedAssistantMode(turn.context.mode)
      ? {
          ...publicCtx,
          pharmacistConsultEnabled: consultOn,
        }
      : null;

  const completion = await callOpenAiChatCompletion({
    config,
    systemPrompt: buildAssistantSystemPrompt({
      pharmacyName: turn.context.pharmacyName,
      runtime: {
        mode: turn.context.mode,
        catalogAccess:
          isPersonalizedAssistantMode(turn.context.mode) && turn.context.catalogAccess,
        pharmacistConsultEnabled: consultOn,
        settings: promptSettings,
        publicContextBlock: ctxForPrompt
          ? formatPharmacyPublicContextForPrompt(ctxForPrompt)
          : null,
        autoFaqsBlock: ctxForPrompt
          ? formatAutoFaqsForPrompt(ctxForPrompt, {
              channel: 'customer_portal',
              publicId,
            })
          : null,
      },
      catalogGrounding,
      channel: 'customer_portal',
    }),
    messages,
  });

  const quotaOutcome = resolveQuotaAfterProviderCall({
    reserved: true,
    providerOk: completion.ok,
  });

  if (quotaOutcome === 'release_reservation') {
    await releaseCustomerAssistantTurn(publicId);
  }

  if (!completion.ok) {
    return {
      ok: false,
      code: completion.code,
      message: completion.message,
    };
  }

  if (quotaOutcome === 'finalize_usage') {
    const estimatedCostCents = estimateAssistantCostCents({
      promptTokens: completion.promptTokens,
      completionTokens: completion.completionTokens,
    });
    await finalizeCustomerAssistantTurn({
      publicId,
      promptTokens: completion.promptTokens,
      completionTokens: completion.completionTokens,
      estimatedCostCents,
    });
  }

  return {
    ok: true,
    reply: sanitizeCommercialAssistantReply({
      reply: completion.content,
      productCount: productCards.length,
      sought: catalog.sought,
      askedBudget,
      followUpYes,
      channel: 'customer_portal',
    }),
    escalated: false,
    products: productCards,
  };
}
