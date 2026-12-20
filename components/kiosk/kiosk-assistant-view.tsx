'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Loader2,
  MessageCircleHeart,
  RefreshCw,
  Send,
  ShoppingCart,
  Stethoscope,
  Store,
  X,
} from 'lucide-react';

import {
  createKioskPharmacistConsultAction,
  pollKioskPharmacistConsultAction,
} from '@/app/k/asistente/consult-actions';
import { sendKioskAssistantMessageAction } from '@/app/k/asistente/actions';
import { transcribeKioskAssistantAudioAction } from '@/app/k/asistente/transcribe-action';
import { SuggestedPromptsGrid } from '@/components/assistant/suggested-prompts-grid';
import { VoiceDictationControl } from '@/components/assistant/voice-dictation-control';
import { CONSULT_PHARMACIST_QUICK_REPLY } from '@/lib/kiosk/assistant/safety';
import { KioskAssistantProductCards } from '@/components/kiosk/kiosk-assistant-product-cards';
import { ScannableQr } from '@/components/kiosk/scannable-qr';
import { useKioskCart } from '@/components/kiosk/kiosk-cart-provider';
import {
  listSuggestedAssistantPrompts,
  type SuggestedPrompt,
} from '@/lib/assistant/suggested-prompts';
import {
  ASSISTANT_IDLE_MS,
  bindConversationToSession,
  emptyAssistantConversation,
  isConversationIdle,
  readStoredAssistantConversation,
  writeStoredAssistantConversation,
  type AssistantActiveConsult,
  type AssistantConversationBinding,
  type AssistantConversationState,
} from '@/lib/kiosk/assistant/conversation-state';
import {
  CONSULT_CLIENT_MESSAGE_MAX,
  CONSULT_KIOSK_POLL_MS,
} from '@/lib/kiosk/assistant/consults/types';
import {
  ASSISTANT_MAX_USER_CHARS,
  type AssistantChatMessage,
  type AssistantProductCard,
  type AssistantReplyAction,
} from '@/lib/kiosk/assistant/types';
import { getOrCreateClientTurn } from '@/lib/kiosk/client-turn-state';
import { endKioskClientPurchaseSession } from '@/lib/kiosk/end-client-purchase-session';
import { useKioskKeyboardInset } from '@/components/kiosk/use-kiosk-keyboard-inset';
import { cn } from '@/lib/utils';

function productsMapToRecord(
  map: Record<number, AssistantProductCard[]>
): Record<string, AssistantProductCard[]> {
  const out: Record<string, AssistantProductCard[]> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v?.length) out[k] = v;
  }
  return out;
}

function productsRecordToMap(
  record: Record<string, AssistantProductCard[]>
): Record<number, AssistantProductCard[]> {
  const out: Record<number, AssistantProductCard[]> = {};
  for (const [k, v] of Object.entries(record)) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || !v?.length) continue;
    out[idx] = v;
  }
  return out;
}

function newClientRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `consult-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function KioskAssistantView({
  pharmacyName,
  assistantName = 'Asistente FarmaFácil',
  welcomeText,
  mode = 'demo',
  pharmacistConsultEnabled = false,
  voiceEnabled = false,
  sessionBinding,
}: {
  pharmacyName: string;
  assistantName?: string;
  welcomeText: string;
  mode?: 'demo' | 'trial_personalized' | 'contracted';
  /** CONTRATADO + permiso comercial: habilita envío digital. */
  pharmacistConsultEnabled?: boolean;
  /** Dictado STT del kiosko; off salvo ASSISTANT_KIOSK_VOICE_DICTATION. */
  voiceEnabled?: boolean;
  sessionBinding: AssistantConversationBinding;
}) {
  const router = useRouter();
  const { itemCount, touchActivity: touchCart, clear: clearCart } =
    useKioskCart();
  const [messages, setMessages] = React.useState<AssistantChatMessage[]>([
    { role: 'assistant', content: welcomeText },
  ]);
  const [productsByMessage, setProductsByMessage] = React.useState<
    Record<number, AssistantProductCard[]>
  >({});
  const [actionsByMessage, setActionsByMessage] = React.useState<
    Record<number, AssistantReplyAction[]>
  >({});
  const [activeConsults, setActiveConsults] = React.useState<
    AssistantActiveConsult[]
  >([]);
  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showQuick, setShowQuick] = React.useState(true);
  const [hydrated, setHydrated] = React.useState(false);
  const [composeOpen, setComposeOpen] = React.useState(false);
  const [consultDraft, setConsultDraft] = React.useState('');
  const [consultSending, setConsultSending] = React.useState(false);
  const lastActivityAt = React.useRef(Date.now());
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const composerRef = React.useRef<HTMLDivElement | null>(null);
  const shellRef = React.useRef<HTMLDivElement | null>(null);
  const deliveredIdsRef = React.useRef<Set<string>>(new Set());
  const [composerFocused, setComposerFocused] = React.useState(false);
  const keyboardLayout = useKioskKeyboardInset(composerFocused);
  const keyboardOpen = keyboardLayout.keyboardOpen;

  const syncComposerFocus = React.useCallback(() => {
    const active = document.activeElement;
    const root = shellRef.current;
    const focused = Boolean(
      active &&
        root?.contains(active) &&
        (active instanceof HTMLTextAreaElement ||
          active instanceof HTMLInputElement)
    );
    setComposerFocused(focused);
  }, []);

  const keepComposerVisible = React.useCallback(() => {
    setComposerFocused(true);
    window.setTimeout(() => {
      inputRef.current?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
      composerRef.current?.scrollIntoView({
        block: 'end',
        inline: 'nearest',
      });
    }, 80);
  }, []);

  const releaseComposerFocus = React.useCallback(() => {
    window.setTimeout(() => {
      syncComposerFocus();
    }, 160);
  }, [syncComposerFocus]);

  React.useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    const maxHeight = keyboardOpen ? 132 : 176;
    input.style.height = `${Math.min(Math.max(input.scrollHeight, keyboardOpen ? 88 : 104), maxHeight)}px`;
  }, [draft, keyboardOpen]);

  /**
   * Decisión 02/12/2026: el kiosko no abre consulta digital.
   * El cliente se deriva al mostrador; el canal digital vive solo en /e.
   */
  const digitalConsultEnabled = false;
  const suggestedPrompts = React.useMemo(() => {
    const base = listSuggestedAssistantPrompts({
      channel: 'kiosk',
      pharmacistConsultEnabled: false,
    });
    // Sustituye «Consultar al farmacéutico» por mostrador cuando no hay canal digital.
    return [
      ...base,
      {
        id: 'counter',
        label: 'Acércate al mostrador',
        message: '',
        icon: 'stethoscope' as const,
        requiresConsult: true,
      },
    ];
  }, []);
  void pharmacistConsultEnabled;

  function currentTurnToken(): string {
    return getOrCreateClientTurn(sessionBinding).token;
  }

  const touchActivity = React.useCallback(() => {
    lastActivityAt.current = Date.now();
    touchCart();
  }, [touchCart]);

  React.useEffect(() => {
    function onActivity() {
      touchActivity();
    }
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, [touchActivity]);

  const initialMessage = React.useMemo(
    (): AssistantChatMessage => ({ role: 'assistant', content: welcomeText }),
    [welcomeText]
  );

  React.useEffect(() => {
    const now = Date.now();
    const stored = readStoredAssistantConversation();
    if (stored) {
      let next = bindConversationToSession(
        stored,
        sessionBinding,
        welcomeText
      );
      if (isConversationIdle(next, now)) {
        next = emptyAssistantConversation(welcomeText, sessionBinding);
        void endKioskClientPurchaseSession();
      } else if (next.messages.length <= 1) {
        // Conversación sin turnos de cliente: alinear bienvenida con config vigente.
        next = emptyAssistantConversation(welcomeText, sessionBinding);
      }
      setMessages(next.messages);
      setProductsByMessage(productsRecordToMap(next.productsByMessage));
      setActiveConsults(next.activeConsults);
      deliveredIdsRef.current = new Set(
        next.activeConsults
          .filter((c) => c.replyDelivered)
          .map((c) => c.id)
      );
      setShowQuick(next.messages.length <= 1);
      lastActivityAt.current = next.updatedAt;
    } else {
      setMessages([initialMessage]);
      setProductsByMessage({});
      setActiveConsults([]);
      setShowQuick(true);
    }
    setHydrated(true);
  }, [sessionBinding, welcomeText, initialMessage]);

  React.useEffect(() => {
    if (!hydrated) return;
    const state: AssistantConversationState = {
      pharmacyId: sessionBinding.pharmacyId,
      deviceId: sessionBinding.deviceId,
      sessionId: sessionBinding.sessionId,
      messages,
      productsByMessage: productsMapToRecord(productsByMessage),
      activeConsults,
      updatedAt: lastActivityAt.current,
    };
    writeStoredAssistantConversation(state);
  }, [messages, productsByMessage, activeConsults, hydrated, sessionBinding]);

  React.useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      if (Date.now() - lastActivityAt.current >= ASSISTANT_IDLE_MS) {
        void endKioskClientPurchaseSession().then(() => {
          clearCart();
          setMessages([initialMessage]);
          setProductsByMessage({});
          setActiveConsults([]);
          setDraft('');
          setConsultDraft('');
          setComposeOpen(false);
          setError(null);
          setShowQuick(true);
          router.replace('/k');
        });
      }
    }, 15_000);
    return () => window.clearInterval(id);
  }, [router, initialMessage, hydrated, clearCart]);

  // Poll respuestas del farmacéutico solo para consultas de esta conversación.
  React.useEffect(() => {
    if (!hydrated || !digitalConsultEnabled) return;
    const pending = activeConsults.filter((c) => !c.replyDelivered);
    if (pending.length === 0) return;

    let cancelled = false;
    async function applyPollResult(
      item: (typeof pending)[number],
      result: Awaited<ReturnType<typeof pollKioskPharmacistConsultAction>>
    ): Promise<'auth_fail' | 'ok'> {
      if (!result.ok) {
        if (
          result.code === 'session_missing' ||
          result.code === 'session_invalid'
        ) {
          await endKioskClientPurchaseSession();
          clearCart();
          router.replace('/k/pair');
          return 'auth_fail';
        }
        if (
          result.code === 'turn_revoked' ||
          result.code === 'forbidden' ||
          result.code === 'not_found'
        ) {
          setActiveConsults((prev) => prev.filter((c) => c.id !== item.id));
        }
        return 'ok';
      }

      if (result.consult.status === 'expired') {
        if (!deliveredIdsRef.current.has(item.id)) {
          deliveredIdsRef.current.add(item.id);
          setActiveConsults((prev) =>
            prev.map((c) =>
              c.id === item.id ? { ...c, replyDelivered: true } : c
            )
          );
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: result.consult.late
                ? `La consulta ${result.consult.displayCode} ha caducado. Si el farmacéutico respondió más tarde, acércate al mostrador con ese código.`
                : `La consulta ${result.consult.displayCode} ha caducado sin respuesta en pantalla. Acércate al mostrador si aún necesitas ayuda.`,
            },
          ]);
        }
        return 'ok';
      }

      if (
        (result.consult.status === 'answered' ||
          result.consult.status === 'resolved') &&
        result.consult.reply &&
        !deliveredIdsRef.current.has(item.id)
      ) {
        deliveredIdsRef.current.add(item.id);
        setActiveConsults((prev) =>
          prev.map((c) =>
            c.id === item.id ? { ...c, replyDelivered: true } : c
          )
        );
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: `Respuesta del farmacéutico (${result.consult.displayCode}):\n${result.consult.reply}`,
          },
        ]);
        touchActivity();
      }
      return 'ok';
    }

    async function tick() {
      if (cancelled) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      const turnToken = currentTurnToken();
      const targets = pending.filter(
        (item) => !deliveredIdsRef.current.has(item.id)
      );
      if (targets.length === 0) return;

      const settled = await Promise.all(
        targets.map(async (item) => ({
          item,
          result: await pollKioskPharmacistConsultAction({
            consultId: item.id,
            turnToken,
          }),
        }))
      );
      if (cancelled) return;

      for (const { item, result } of settled) {
        const outcome = await applyPollResult(item, result);
        if (outcome === 'auth_fail') return;
      }
    }

    void tick();
    const id = window.setInterval(() => {
      void tick();
    }, CONSULT_KIOSK_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [
    hydrated,
    digitalConsultEnabled,
    activeConsults,
    clearCart,
    router,
    touchActivity,
  ]);

  React.useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, sending, productsByMessage, composeOpen]);

  function resetConversation() {
    touchActivity();
    void endKioskClientPurchaseSession().then(() => {
      // Nuevo turno local tras invalidar el anterior en servidor.
      getOrCreateClientTurn(sessionBinding);
      setMessages([initialMessage]);
      setProductsByMessage({});
      setActionsByMessage({});
      setActiveConsults([]);
      deliveredIdsRef.current = new Set();
      setDraft('');
      setConsultDraft('');
      setComposeOpen(false);
      setError(null);
      setShowQuick(true);
      setSending(false);
      // Recupera nombre/bienvenida/config vigentes sin reinstalar APK.
      router.refresh();
      inputRef.current?.focus();
    });
  }

  function abandonPurchaseSession() {
    void endKioskClientPurchaseSession().then(() => {
      clearCart();
      setMessages([initialMessage]);
      setProductsByMessage({});
      setActiveConsults([]);
      deliveredIdsRef.current = new Set();
      setDraft('');
      setConsultDraft('');
      setComposeOpen(false);
      setError(null);
      setShowQuick(true);
    });
  }

  function openConsultComposer() {
    touchActivity();
    setError(null);
    if (!digitalConsultEnabled) {
      // Sin consulta digital: orientar al mostrador (sin llamada al servidor).
      setShowQuick(false);
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: 'Quiero hablar con el farmacéutico.' },
        { role: 'assistant', content: CONSULT_PHARMACIST_QUICK_REPLY },
      ]);
      return;
    }
    setComposeOpen(true);
    setShowQuick(false);
  }

  async function submitPharmacistConsult() {
    if (consultSending || !digitalConsultEnabled) return;
    touchActivity();
    setError(null);
    const text = consultDraft.trim();
    if (!text) {
      setError('Escribe tu consulta antes de enviarla.');
      return;
    }

    setConsultSending(true);
    const result = await createKioskPharmacistConsultAction({
      message: text,
      clientRequestId: newClientRequestId(),
      turnToken: currentTurnToken(),
    });
    setConsultSending(false);

    if (!result.ok) {
      if (
        result.code === 'session_missing' ||
        result.code === 'session_invalid'
      ) {
        await endKioskClientPurchaseSession();
        clearCart();
        router.replace('/k/pair');
        return;
      }
      if (result.code === 'commercially_blocked') {
        router.replace('/k');
        return;
      }
      if (
        result.code === 'invalid_turn' ||
        result.code === 'turn_revoked' ||
        result.code === 'turn_mismatch'
      ) {
        await endKioskClientPurchaseSession();
        getOrCreateClientTurn(sessionBinding);
        setError(result.message);
        return;
      }
      if (result.code === 'consults_disabled') {
        setComposeOpen(false);
        setMessages((prev) => [
          ...prev,
          { role: 'user', content: 'Quiero consultar al farmacéutico.' },
          { role: 'assistant', content: result.message },
        ]);
        return;
      }
      setError(result.message);
      return;
    }

    setComposeOpen(false);
    setConsultDraft('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text },
      {
        role: 'assistant',
        content: `Consulta enviada (${result.consult.displayCode}). El equipo farmacéutico te responderá aquí cuando pueda. No hace falta quedarte delante de la pantalla todo el tiempo, pero si cambias de cliente o se reinicia el kiosko, la respuesta no se mostrará al siguiente usuario.`,
      },
    ]);
    setActiveConsults((prev) => {
      if (prev.some((c) => c.id === result.consult.id)) return prev;
      return [
        ...prev,
        {
          id: result.consult.id,
          displayCode: result.consult.displayCode,
          replyDelivered: false,
        },
      ].slice(-5);
    });
  }

  async function sendMessage(raw: string, intent?: 'consult_pharmacist') {
    if (sending) return;
    touchActivity();
    setError(null);

    if (intent === 'consult_pharmacist' && digitalConsultEnabled) {
      openConsultComposer();
      return;
    }

    const text = raw.trim();
    if (!intent && !text) return;

    const historyForApi = messages.filter(
      (m, idx) => !(idx === 0 && m.role === 'assistant')
    );

    if (!intent) {
      setMessages((prev) => [...prev, { role: 'user', content: text }]);
      setDraft('');
      setShowQuick(false);
    } else {
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: 'Quiero consultar al farmacéutico.' },
      ]);
      setShowQuick(false);
    }

    setSending(true);
    const result = await sendKioskAssistantMessageAction({
      message: intent ? '' : text,
      history: historyForApi,
      intent,
    });
    setSending(false);

    if (!result.ok) {
      if (
        result.code === 'session_missing' ||
        result.code === 'session_invalid' ||
        result.code === 'session_revoked'
      ) {
        await endKioskClientPurchaseSession();
        clearCart();
        router.replace('/k/pair');
        return;
      }
      if (result.code === 'commercially_blocked') {
        router.replace('/k');
        return;
      }
      if (
        result.code === 'module_disabled' ||
        result.code === 'limit_exceeded'
      ) {
        router.refresh();
        setError(result.message);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content:
            result.message ||
            'No he podido completar esa consulta. Prueba una pregunta sugerida o acércate al mostrador.',
        },
      ]);
      setError(result.message);
      return;
    }

    setMessages((prev) => {
      const next = [
        ...prev,
        { role: 'assistant' as const, content: result.reply },
      ];
      const assistantIdx = next.length - 1;
      if (result.products && result.products.length > 0) {
        queueMicrotask(() => {
          setProductsByMessage((map) => ({
            ...map,
            [assistantIdx]: result.products!,
          }));
        });
      }
      if (result.actions && result.actions.length > 0) {
        queueMicrotask(() => {
          setActionsByMessage((map) => ({
            ...map,
            [assistantIdx]: result.actions!,
          }));
        });
      }
      return next;
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    void sendMessage(draft);
  }

  return (
    <div
      ref={shellRef}
      className="flex min-h-[100dvh] flex-col overflow-hidden bg-[#F7F9FA]"
      onFocusCapture={syncComposerFocus}
      onBlurCapture={releaseComposerFocus}
      style={
        keyboardLayout.height
          ? {
              position: 'fixed',
              left: 0,
              right: 0,
              top: keyboardLayout.offsetTop,
              height: keyboardLayout.height,
              maxHeight: keyboardLayout.height,
              // min-h-[100dvh] no puede impedir el recorte del teclado.
              minHeight: keyboardLayout.height,
            }
          : undefined
      }
    >
      <header className="sticky top-0 z-20 border-b border-[#1ABBB3]/25 bg-[#1ABBB3] px-4 pb-4 pt-4 text-white shadow-md sm:px-6 lg:px-8 lg:pb-5 lg:pt-5">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 lg:gap-4">
          <Link
            href="/k"
            onClick={abandonPurchaseSession}
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 active:scale-95 lg:h-16 lg:w-16"
            aria-label="Volver al inicio"
          >
            <ArrowLeft className="h-7 w-7 lg:h-8 lg:w-8" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl lg:text-3xl">
              {assistantName}
            </h1>
            <p className="truncate text-sm text-white/80 lg:text-base">
              {pharmacyName}
              {mode === 'demo' ? ' · Demo' : ''}
            </p>
          </div>
          <Link
            href="/k/carrito"
            className="relative flex h-14 min-w-[3.5rem] items-center justify-center rounded-2xl bg-white px-3 text-[#1a9a9d] shadow active:scale-95 sm:px-4 lg:h-16"
            aria-label="Ir al carrito"
          >
            <ShoppingCart className="h-6 w-6 lg:h-7 lg:w-7" />
            {itemCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-slate-900 px-1 text-xs font-bold text-white">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={resetConversation}
            className="flex h-14 items-center gap-2 rounded-2xl bg-white px-3 text-sm font-semibold text-[#1a9a9d] shadow active:scale-95 sm:px-4 lg:h-16 lg:text-base"
          >
            <RefreshCw className="h-5 w-5" />
            <span className="hidden sm:inline">Nueva</span>
          </button>
        </div>
      </header>

      <div
        ref={listRef}
        className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto px-3 py-4 sm:px-5 lg:px-6 lg:py-5"
      >
        <ul className="space-y-3 lg:space-y-4">
          {messages.map((m, i) => (
            <li
              key={`${m.role}-${i}`}
              className={cn(
                'flex flex-col',
                m.role === 'user' ? 'items-end' : 'items-start'
              )}
            >
              <div
                className={cn(
                  'max-w-[98%] whitespace-pre-wrap rounded-3xl px-5 py-4 text-xl leading-relaxed shadow-sm sm:max-w-[94%] sm:px-6 sm:py-5 sm:text-2xl lg:text-[1.65rem]',
                  m.role === 'user'
                    ? 'rounded-br-lg bg-[#1ABBB3] text-white'
                    : 'rounded-bl-lg bg-white text-slate-800 ring-1 ring-slate-200/70'
                )}
              >
                {m.content}
              </div>
              {m.role === 'assistant' && actionsByMessage[i]?.length ? (
                <div className="mt-2 flex w-full max-w-[98%] flex-wrap gap-3 sm:max-w-[94%]">
                  {actionsByMessage[i]!.map((action) => {
                    if (
                      (action.kind === 'maps_qr' ||
                        action.kind === 'entrypoint_qr') &&
                      action.qrValue
                    ) {
                      return (
                        <div
                          key={action.id}
                          className="flex w-full flex-col items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200/70"
                        >
                          <p className="text-center text-base font-semibold text-slate-800 sm:text-lg">
                            {action.label}
                          </p>
                          <ScannableQr value={action.qrValue} size={200} />
                        </div>
                      );
                    }
                    if (action.kind === 'consult') {
                      return digitalConsultEnabled ? (
                        <button
                          key={action.id}
                          type="button"
                          className="rounded-2xl bg-[#0B0B0B] px-4 py-2 text-sm font-semibold text-white"
                          onClick={openConsultComposer}
                        >
                          {action.label}
                        </button>
                      ) : null;
                    }
                    if (!action.href) return null;
                    return (
                      <Link
                        key={action.id}
                        href={action.href}
                        className="inline-flex min-h-14 items-center rounded-2xl border border-slate-200 bg-white px-5 py-3 text-base font-semibold text-slate-800 sm:text-lg"
                      >
                        {action.label}
                      </Link>
                    );
                  })}
                </div>
              ) : null}
              {m.role === 'assistant' && productsByMessage[i]?.length ? (
                <div className="mt-1 w-full max-w-[98%] sm:max-w-[94%]">
                  <KioskAssistantProductCards
                    products={productsByMessage[i]}
                    demoMode={mode === 'demo'}
                  />
                </div>
              ) : null}
            </li>
          ))}
          {sending ? (
            <li className="flex justify-start">
              <div className="flex items-center gap-2 rounded-3xl rounded-bl-lg bg-white px-4 py-3 text-slate-500 shadow-sm ring-1 ring-slate-200/70 sm:px-5 sm:py-4">
                <Loader2 className="h-5 w-5 animate-spin text-[#1ABBB3]" />
                <span className="text-lg sm:text-xl">Preparando respuesta…</span>
              </div>
            </li>
          ) : null}
        </ul>

        {showQuick ? (
          <div className="mt-5 space-y-3">
            {messages.length > 1 ? (
              <p className="text-sm font-medium text-slate-600">
                Preguntas sugeridas
              </p>
            ) : null}
            <SuggestedPromptsGrid
              variant="kiosk"
              prompts={suggestedPrompts}
              disabled={sending || consultSending}
              onSelect={(prompt: SuggestedPrompt) => {
                if (prompt.requiresConsult || prompt.id === 'counter') {
                  openConsultComposer();
                  return;
                }
                void sendMessage(prompt.message);
              }}
            />
          </div>
        ) : (
          <div className="mt-4">
            <button
              type="button"
              className="text-base font-semibold text-[#0D9488] underline"
              onClick={() => setShowQuick(true)}
            >
              Ver preguntas sugeridas
            </button>
          </div>
        )}

        {composeOpen ? (
          <div className="mt-5 rounded-3xl border border-[#1ABBB3]/35 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Consulta al farmacéutico
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Escribe una duda breve. No incluyas nombre, teléfono ni datos
                  personales. No se envía el historial del chat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <textarea
              rows={4}
              value={consultDraft}
              maxLength={CONSULT_CLIENT_MESSAGE_MAX}
              disabled={consultSending}
              onChange={(e) => {
                touchActivity();
                setConsultDraft(e.target.value);
              }}
              placeholder="Ej.: Busco orientación sobre protectores solares infantiles…"
              className="w-full resize-none rounded-2xl border-0 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none ring-1 ring-slate-200 focus:ring-4 focus:ring-[#1ABBB3]/35 disabled:opacity-60"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={consultSending || !consultDraft.trim()}
                onClick={() => void submitPharmacistConsult()}
                className="inline-flex h-12 items-center gap-2 rounded-2xl bg-[#0B0B0B] px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {consultSending ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Stethoscope className="h-5 w-5" />
                )}
                Enviar consulta
              </button>
              <button
                type="button"
                disabled={consultSending}
                onClick={() => setComposeOpen(false)}
                className="inline-flex h-12 items-center rounded-2xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : null}

      </div>

      <div
        ref={composerRef}
        className="sticky bottom-0 border-t border-slate-200/80 bg-[#F7F9FA]/95 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-5 lg:px-6"
      >
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3">
          {error ? (
            <p
              className="rounded-2xl bg-red-50 px-4 py-3 text-base text-red-700"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          {keyboardOpen ? null : (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={sending || consultSending}
                onClick={openConsultComposer}
                className="inline-flex h-16 items-center gap-2 self-stretch rounded-2xl bg-[#0B0B0B] px-5 text-lg font-semibold text-white active:scale-[0.99] disabled:opacity-60 sm:h-[4.5rem] sm:self-start sm:text-xl"
              >
                {digitalConsultEnabled ? (
                  <Stethoscope className="h-5 w-5" />
                ) : (
                  <Store className="h-5 w-5" />
                )}
                {digitalConsultEnabled
                  ? 'Consultar al farmacéutico'
                  : 'Acércate al mostrador'}
              </button>
              <p className="max-w-xl text-xs leading-snug text-slate-500 sm:text-sm">
                {digitalConsultEnabled
                  ? 'Envía una consulta breve al equipo de la farmacia. No se comparte el historial del chat.'
                  : 'La consulta digital no está disponible. Acércate al mostrador para atención farmacéutica.'}
              </p>
            </div>
          )}

          <form onSubmit={onSubmit} className="flex flex-col gap-2 sm:gap-3">
            {voiceEnabled ? (
              <VoiceDictationControl
                size="kiosk"
                disabled={sending}
                onAudioReady={async (audio) => {
                  const r = await transcribeKioskAssistantAudioAction(audio);
                  if (!r.ok) return { ok: false, message: r.message };
                  return { ok: true, text: r.text };
                }}
                onTranscript={(text) => {
                  touchActivity();
                  setDraft((prev) =>
                    prev.trim() ? `${prev.trim()} ${text}` : text
                  );
                }}
                onError={(msg) => setError(msg)}
              />
            ) : null}
            <div className="flex items-end gap-2 sm:gap-3">
              <label className="sr-only" htmlFor="kiosk-assistant-input">
                Escribe tu consulta
              </label>
              <textarea
                id="kiosk-assistant-input"
                ref={inputRef}
                rows={voiceEnabled ? 2 : 3}
                value={draft}
                maxLength={ASSISTANT_MAX_USER_CHARS}
                disabled={sending}
                onChange={(e) => {
                  touchActivity();
                  setDraft(e.target.value);
                }}
                onFocus={keepComposerVisible}
                onBlur={releaseComposerFocus}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(draft);
                  }
                }}
                placeholder={
                  voiceEnabled
                    ? 'Escribe tu consulta… (revisa el dictado antes de enviar)'
                    : 'Escribe tu consulta…'
                }
                className={cn(
                  'flex-1 resize-none overflow-y-auto rounded-2xl border-0 bg-white px-4 py-4 text-xl text-slate-900 shadow-inner outline-none ring-1 ring-slate-200 placeholder:text-slate-400 focus:ring-4 focus:ring-[#1ABBB3]/35 disabled:opacity-60 sm:text-2xl',
                  keyboardOpen
                    ? 'min-h-[5.5rem] max-h-[8.25rem]'
                    : voiceEnabled
                      ? 'min-h-[5rem] sm:min-h-[5.5rem]'
                      : 'min-h-[6.5rem] sm:min-h-[7.25rem]'
                )}
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className={cn(
                  'flex shrink-0 items-center justify-center rounded-2xl bg-[#1ABBB3] text-white shadow-md active:scale-95 disabled:opacity-50',
                  voiceEnabled
                    ? 'h-[5rem] w-[5rem] sm:h-[5.5rem] sm:w-[5.5rem]'
                    : 'h-[6.5rem] w-[6.5rem] sm:h-[7.25rem] sm:w-[7.25rem]'
                )}
                aria-label="Enviar"
              >
                {sending ? (
                  <Loader2 className="h-8 w-8 animate-spin" />
                ) : (
                  <Send className="h-8 w-8" />
                )}
              </button>
            </div>
          </form>

          {keyboardOpen ? null : (
            <p className="flex items-start gap-2 text-xs leading-snug text-slate-500 sm:text-sm">
              <MessageCircleHeart className="mt-0.5 h-4 w-4 shrink-0 text-[#1a9a9d]" />
              Orientación general: no sustituye al profesional sanitario. Ante
              dudas clínicas o urgencias, consulta al farmacéutico o a urgencias.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
