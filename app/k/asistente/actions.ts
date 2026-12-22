'use server';

import {
  formatCatalogHitsForPrompt,
  searchAssistantCatalog,
} from '@/lib/kiosk/assistant/catalog-search';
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
  beginAssistantTurn,
  finalizeAssistantTurn,
  releaseAssistantTurn,
} from '@/lib/kiosk/assistant/runtime';
import {
  evaluateAssistantSafety,
  resolveConsultPharmacistReply,
} from '@/lib/kiosk/assistant/safety';
import {
  canReserveQuota,
  demoSafePromptSettings,
  resolveQuotaAfterProviderCall,
} from '@/lib/kiosk/assistant/turn-gates';
import { sanitizeCommercialAssistantReply } from '@/lib/kiosk/assistant/commercial-reply';
import type {
  AssistantProductCard,
  AssistantSendResult,
} from '@/lib/kiosk/assistant/types';
import { loadAssistantRuntimeStatus } from '@/lib/kiosk/assistant/runtime';
import { requireValidKioskDeviceSession } from '@/lib/kiosk/device-session';
import { loadKioskHomeContext } from '@/lib/kiosk/home-context';
import {
  formatAutoFaqsForPrompt,
  matchDeterministicAutoFaq,
  matchDeterministicCustomFaq,
} from '@/lib/assistant/auto-faqs';
import { customerAssistantAvailabilityMessage } from '@/lib/assistant/customer-availability';
import { formatPharmacyPublicContextForPrompt } from '@/lib/assistant/pharmacy-public-context';
import { loadPharmacyPublicContext } from '@/lib/assistant/load-pharmacy-public-context';
import { resolvePharmacistConsultEnabled } from '@/lib/kiosk/assistant/pharmacist-consult';
import { isPersonalizedAssistantMode } from '@/lib/kiosk/assistant/personalized-mode';

/**
 * Envía un turno al asistente. La farmacia sale solo de la sesión validada.
 * Si hay intención de producto: búsqueda controlada (demo o RPC 043), jamás SQL libre.
 */
export async function sendKioskAssistantMessageAction(input: {
  message: string;
  history?: unknown;
  intent?: 'consult_pharmacist';
}): Promise<AssistantSendResult> {
  const session = await requireValidKioskDeviceSession();
  if (!session.ok) {
    if (session.reason === 'commercially_blocked') {
      return {
        ok: false,
        code: 'commercially_blocked',
        message: 'El kiosko no está disponible por el estado comercial.',
      };
    }
    if (session.reason === 'revoked') {
      return {
        ok: false,
        code: 'session_revoked',
        message: 'Sesión de kiosko no válida.',
      };
    }
    if (session.reason === 'missing') {
      return {
        ok: false,
        code: 'session_missing',
        message: 'Sesión de kiosko no válida.',
      };
    }
    return {
      ok: false,
      code: 'session_invalid',
      message: 'Sesión de kiosko no válida.',
    };
  }

  if (input.intent === 'consult_pharmacist') {
    const runtime = await loadAssistantRuntimeStatus();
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
        channel: 'kiosk',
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
    pharmacyId: session.session.pharmacyId,
    deviceId: session.session.deviceId,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      code: 'rate_limited',
      message:
        'Has enviado demasiadas consultas seguidas. Espera unos minutos o pregunta en el mostrador.',
    };
  }

  const safety = evaluateAssistantSafety(normalized.text);
  if (safety.action === 'escalate_emergency') {
    return { ok: true, reply: safety.reply, escalated: true, products: [] };
  }
  if (safety.action === 'escalate_pharmacist') {
    return { ok: true, reply: safety.reply, escalated: true, products: [] };
  }

  const runtimePeek = await loadAssistantRuntimeStatus();
  const [publicCtx, home] = await Promise.all([
    runtimePeek.ok
      ? loadPharmacyPublicContext(session.session.pharmacyId)
      : Promise.resolve(null),
    loadKioskHomeContext(session.session),
  ]);
  if (publicCtx && runtimePeek.ok) {
    const consultOn = resolvePharmacistConsultEnabled({
      mode: runtimePeek.context.mode,
      entitlementFlag: runtimePeek.context.pharmacistConsultEnabled,
    });
    const auto = matchDeterministicAutoFaq(
      normalized.text,
      { ...publicCtx, pharmacistConsultEnabled: consultOn },
      {
        channel: 'kiosk',
        publicId: home.entrypoint?.publicId ?? null,
      }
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
    return {
      ok: false,
      code: 'config_missing',
      message: customerAssistantAvailabilityMessage('config_missing'),
    };
  }

  const turn = await beginAssistantTurn();
  if (!turn.ok) {
    if (turn.code === 'module_disabled') {
      return { ok: false, code: 'module_disabled', message: turn.message };
    }
    if (turn.code === 'limit_exceeded') {
      return { ok: false, code: 'limit_exceeded', message: turn.message };
    }
    if (turn.code === 'commercially_blocked') {
      return {
        ok: false,
        code: 'commercially_blocked',
        message: turn.message,
      };
    }
    if (turn.code === 'session_invalid') {
      return { ok: false, code: 'session_invalid', message: turn.message };
    }
    return { ok: false, code: 'busy', message: turn.message };
  }

  if (turn.context.pharmacyId !== session.session.pharmacyId) {
    console.error('[assistant] pharmacy mismatch');
    await releaseAssistantTurn();
    return {
      ok: false,
      code: 'session_invalid',
      message: 'Sesión de kiosko no válida.',
    };
  }

  const prior = sanitizeHistoryForModel(input.history);
  const catalog = await searchAssistantCatalog({
    userMessage: normalized.text,
    mode: turn.context.mode,
    catalogAccess: turn.context.catalogAccess,
    pharmacyId: session.session.pharmacyId,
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
    canAddToCart: p.canAddToCart,
    imageUrl: null,
  }));

  const catalogGrounding = catalog.sought
    ? formatCatalogHitsForPrompt(catalog.products, catalog.sought)
    : null;

  const pharmacyName =
    home.pharmacyName || session.session.displayName || 'Tu farmacia';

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
  const publicContextBlock =
    isPersonalizedAssistantMode(turn.context.mode) && publicCtx
      ? formatPharmacyPublicContextForPrompt({
          ...publicCtx,
          pharmacistConsultEnabled: consultOn,
        })
      : null;
  const autoFaqsBlock =
    isPersonalizedAssistantMode(turn.context.mode) && publicCtx
      ? formatAutoFaqsForPrompt(
          {
            ...publicCtx,
            pharmacistConsultEnabled: consultOn,
          },
          {
            channel: 'kiosk',
            publicId: home.entrypoint?.publicId ?? null,
          }
        )
      : null;

  const completion = await callOpenAiChatCompletion({
    config,
    systemPrompt: buildAssistantSystemPrompt({
      pharmacyName,
      runtime: {
        mode: turn.context.mode,
        catalogAccess:
          isPersonalizedAssistantMode(turn.context.mode) &&
          turn.context.catalogAccess,
        pharmacistConsultEnabled: consultOn,
        settings: promptSettings,
        publicContextBlock,
        autoFaqsBlock,
      },
      catalogGrounding,
      channel: 'kiosk',
    }),
    messages,
  });

  const quotaOutcome = resolveQuotaAfterProviderCall({
    reserved: true,
    providerOk: completion.ok,
  });

  if (quotaOutcome === 'release_reservation') {
    await releaseAssistantTurn();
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
    await finalizeAssistantTurn({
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
      askedBudget: catalog.askedBudget,
      followUpYes: catalog.followUpYes,
      channel: 'kiosk',
    }),
    escalated: false,
    products: productCards,
  };
}
