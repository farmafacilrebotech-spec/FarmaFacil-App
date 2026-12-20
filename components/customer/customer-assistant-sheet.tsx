'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Loader2,
  MessageCircle,
  Package,
  Send,
  ShoppingCart,
  Stethoscope,
  X,
} from 'lucide-react';

import {
  getCustomerAssistantStatusAction,
  sendCustomerAssistantMessageAction,
  transcribeCustomerAssistantAudioAction,
} from '@/app/e/[publicId]/asistente/actions';
import { createCustomerPharmacistConsultAction } from '@/app/e/[publicId]/asistente/consult-actions';
import { SuggestedPromptsGrid } from '@/components/assistant/suggested-prompts-grid';
import { VoiceDictationControl } from '@/components/assistant/voice-dictation-control';
import { ScannableQr } from '@/components/kiosk/scannable-qr';
import {
  listSuggestedAssistantPrompts,
  type SuggestedPrompt,
} from '@/lib/assistant/suggested-prompts';
import {
  ASSISTANT_MAX_HISTORY_MESSAGES,
  ASSISTANT_MAX_USER_CHARS,
  type AssistantChatMessage,
  type AssistantProductCard,
  type AssistantReplyAction,
} from '@/lib/kiosk/assistant/types';
import { CONSULT_CLIENT_MESSAGE_MAX } from '@/lib/kiosk/assistant/consults/types';
import { formatKioskProductPrice } from '@/lib/kiosk/catalog-display';
import type { PharmacyHoursAvailability } from '@/lib/assistant/pharmacy-hours';
import { cn } from '@/lib/utils';

type Props = {
  publicId: string;
  voiceEnabled?: boolean;
  /** Control externo (barra inferior / Mis consultas). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Abre directamente el formulario de consulta al farmacéutico. */
  preferConsultForm?: boolean;
  /** Oculta el FAB (p. ej. cuando se abre solo desde la nav). */
  hideFab?: boolean;
};

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Sheet del asistente en `/e`.
 * FAB arriba-derecha para no tapar fichas/carrito. Dictado = revisar antes de enviar.
 */
export function CustomerAssistantSheet({
  publicId,
  voiceEnabled = false,
  open: openProp,
  onOpenChange,
  preferConsultForm = false,
  hideFab = false,
}: Props) {
  const [openUncontrolled, setOpenUncontrolled] = React.useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? Boolean(openProp) : openUncontrolled;
  function setOpen(next: boolean) {
    if (!controlled) setOpenUncontrolled(next);
    onOpenChange?.(next);
  }
  const [ready, setReady] = React.useState(false);
  const [available, setAvailable] = React.useState(false);
  const [gateMessage, setGateMessage] = React.useState<string | null>(null);
  const [welcome, setWelcome] = React.useState('');
  const [assistantName, setAssistantName] = React.useState('Asistente');
  const [pharmacistConsultEnabled, setPharmacistConsultEnabled] =
    React.useState(false);
  const [consultHours, setConsultHours] =
    React.useState<PharmacyHoursAvailability | null>(null);
  const [customerAuthenticated, setCustomerAuthenticated] =
    React.useState(false);
  const [messages, setMessages] = React.useState<AssistantChatMessage[]>([]);
  const [productsByIdx, setProductsByIdx] = React.useState<
    Record<number, AssistantProductCard[]>
  >({});
  const [actionsByIdx, setActionsByIdx] = React.useState<
    Record<number, AssistantReplyAction[]>
  >({});
  const [draft, setDraft] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = React.useState(false);
  const [consultOpen, setConsultOpen] = React.useState(false);
  const [consultDraft, setConsultDraft] = React.useState('');
  const [consultBusy, setConsultBusy] = React.useState(false);
  const [consultRef, setConsultRef] = React.useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = React.useState(true);

  React.useEffect(() => {
    if (!open) return;
    void refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preferConsultForm, publicId]);

  function applyStatus(
    status: Awaited<ReturnType<typeof getCustomerAssistantStatusAction>>
  ) {
    setReady(true);
    if (!status.ok) {
      setAvailable(false);
      setGateMessage(status.message);
      setPharmacistConsultEnabled(false);
      setConsultHours(null);
      setConsultOpen(false);
      return;
    }
    setAvailable(true);
    setAssistantName(status.context.settings.assistantName || 'Asistente');
    setWelcome(
      status.context.settings.welcomeMessage ||
        'Puedo orientarte sobre el catálogo de esta farmacia. No sustituyo al farmacéutico.'
    );
    const consultEnabled =
      (status.context.mode === 'contracted' ||
        status.context.mode === 'trial_personalized') &&
      status.context.pharmacistConsultEnabled === true;
    setPharmacistConsultEnabled(consultEnabled);
    setConsultHours(status.hours ?? null);
    if (consultEnabled && preferConsultForm) setConsultOpen(true);
    else if (!consultEnabled) setConsultOpen(false);
    setCustomerAuthenticated(status.customerAuthenticated === true);
  }

  async function refreshStatus() {
    applyStatus(await getCustomerAssistantStatusAction(publicId));
  }

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const status = await getCustomerAssistantStatusAction(publicId);
      if (cancelled) return;
      applyStatus(status);
    })();
    return () => {
      cancelled = true;
    };
  }, [publicId]);

  const suggestedPrompts = React.useMemo(
    () =>
      listSuggestedAssistantPrompts({
        channel: 'customer_portal',
        pharmacistConsultEnabled,
      }),
    [pharmacistConsultEnabled]
  );

  // Con hideFab el sheet solo existe cuando el host lo abre: no devolver null
  // mientras carga ni cuando la IA no está disponible (sí puede haber consulta).
  if (!ready && !open) {
    if (hideFab) return null;
    return null;
  }

  if (!available && !open) {
    if (hideFab) return null;
    return (
      <div
        className="fixed left-[max(0.75rem,env(safe-area-inset-left))] z-40 max-w-[min(11rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-md"
        style={{
          bottom:
            'max(5.75rem, calc(env(safe-area-inset-bottom) + 4.75rem))',
        }}
      >
        {gateMessage ||
          'El asistente digital no está disponible en este momento.'}
      </div>
    );
  }

  async function sendChatText(textRaw: string) {
    if (busy) return;
    const text = textRaw.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    setNeedsAccount(false);
    setShowSuggestions(false);
    const history = messages.slice(-ASSISTANT_MAX_HISTORY_MESSAGES);
    setMessages((m) => [...m, { role: 'user', content: text }]);
    setDraft('');
    const res = await sendCustomerAssistantMessageAction({
      publicId,
      message: text,
      history,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      if (res.requiresAccount) setNeedsAccount(true);
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content:
            res.message ||
            'No he podido completar esa consulta. Prueba una pregunta sugerida o el mostrador.',
        },
      ]);
      setShowSuggestions(true);
      return;
    }
    setMessages((m) => {
      const next = [...m, { role: 'assistant' as const, content: res.reply }];
      const idx = next.length - 1;
      if (res.products?.length) {
        setProductsByIdx((prev) => ({ ...prev, [idx]: res.products! }));
      }
      if (res.actions?.length) {
        setActionsByIdx((prev) => ({ ...prev, [idx]: res.actions! }));
      }
      return next;
    });
    setShowSuggestions(true);
  }

  async function sendChat() {
    await sendChatText(draft);
  }

  function onSuggested(prompt: SuggestedPrompt) {
    if (prompt.requiresConsult) {
      openConsult();
      return;
    }
    void sendChatText(prompt.message);
  }

  async function submitConsult() {
    if (consultBusy) return;
    const text = consultDraft.trim();
    if (!text) return;
    setConsultBusy(true);
    setError(null);
    setNeedsAccount(false);
    const res = await createCustomerPharmacistConsultAction({
      publicId,
      message: text,
      clientRequestId: newRequestId(),
    });
    setConsultBusy(false);
    if (!res.ok) {
      setError(res.message);
      if (res.requiresAccount) setNeedsAccount(true);
      return;
    }
    setConsultRef(res.consult.displayCode);
    setConsultDraft('');
    setConsultOpen(false);
    setMessages((m) => [
      ...m,
      {
        role: 'assistant',
        content: `Consulta recibida (${res.consult.displayCode}). El equipo de la farmacia te responderá. Puedes ver el estado en Mi cuenta → Mis consultas.`,
      },
    ]);
  }

  function openConsult() {
    setConsultRef(null);
    setError(null);
    if (!pharmacistConsultEnabled) {
      setConsultOpen(false);
      return;
    }
    if (!customerAuthenticated) {
      setNeedsAccount(true);
      setConsultOpen(false);
      setError(
        'Inicia sesión en Mi cuenta para enviar una consulta al farmacéutico. El formulario solo se muestra con sesión activa.'
      );
      return;
    }
    setNeedsAccount(false);
    setConsultOpen(true);
  }

  function renderActions(actions: AssistantReplyAction[]) {
    return (
      <ul className="mt-2 flex flex-wrap gap-2">
        {actions.map((action) => {
          if (action.kind === 'entrypoint_qr') {
            // En el móvil del cliente no tiene sentido escanear un QR: ya hay enlaces.
            return null;
          }
          if (action.kind === 'maps_qr' && action.qrValue) {
            return (
              <li key={action.id} className="w-full">
                <p className="mb-1 text-[11px] font-medium text-slate-600">
                  {action.label}
                </p>
                <ScannableQr value={action.qrValue} size={140} />
              </li>
            );
          }
          if (action.kind === 'consult') {
            if (!pharmacistConsultEnabled) return null;
            return (
              <li key={action.id}>
                <button
                  type="button"
                  disabled={busy || consultBusy}
                  className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800"
                  onClick={openConsult}
                >
                  {action.label}
                </button>
              </li>
            );
          }
          if (!action.href) return null;
          const external =
            action.href.startsWith('http') || action.href.startsWith('tel:');
          if (external) {
            return (
              <li key={action.id}>
                <a
                  href={action.href}
                  target={action.href.startsWith('tel:') ? undefined : '_blank'}
                  rel="noopener noreferrer"
                  className="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                >
                  {action.label}
                </a>
              </li>
            );
          }
          return (
            <li key={action.id}>
              <Link
                href={action.href}
                className="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
              >
                {action.label}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      {/* FAB abajo-izquierda: no tapa fichas (CTAs a la derecha) ni barra de carrito. */}
      {!hideFab ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            void refreshStatus();
          }}
          className="fixed z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#1ABBB3] text-white shadow-lg shadow-teal-900/20"
          style={{
            bottom:
              'max(5.75rem, calc(env(safe-area-inset-bottom) + 4.75rem))',
            left: 'max(0.75rem, env(safe-area-inset-left))',
          }}
          aria-label="Pregunta al asistente"
        >
          <MessageCircle className="h-5 w-5" />
        </button>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
          <div
            className="flex w-full max-w-[min(32rem,100%)] flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            style={{
              maxHeight: 'min(92dvh, 720px)',
              paddingTop: 'max(0.25rem, env(safe-area-inset-top))',
            }}
            role="dialog"
            aria-modal="true"
            aria-label={assistantName}
          >
            <header className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="min-w-0 pr-2">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {consultOpen
                    ? 'Consulta al farmacéutico'
                    : assistantName}
                </p>
                <p className="text-[11px] text-slate-500">
                  {consultOpen
                    ? 'Mensaje directo a un profesional · no urgente'
                    : 'Asistente virtual · no sustituye al farmacéutico'}
                </p>
              </div>
              <button
                type="button"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-50"
                aria-label="Cerrar"
                onClick={() => {
                  setOpen(false);
                  setConsultOpen(false);
                }}
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
              {!ready ? (
                <p className="flex items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Abriendo…
                </p>
              ) : null}
              {ready && !available ? (
                <p className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700">
                  {gateMessage ||
                    'El asistente digital no está disponible en este momento.'}
                </p>
              ) : null}
              {available && messages.length === 0 && !consultOpen ? (
                <div className="space-y-2">
                  <p className="rounded-2xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    {welcome}
                  </p>
                  <SuggestedPromptsGrid
                    variant="mobile"
                    prompts={suggestedPrompts}
                    disabled={busy || consultBusy}
                    onSelect={onSuggested}
                  />
                </div>
              ) : null}
              {available && showSuggestions && messages.length > 0 ? (
                <details className="rounded-xl border border-slate-100 bg-slate-50/80 px-2 py-1.5">
                  <summary className="cursor-pointer text-[11px] font-medium text-slate-600">
                    Preguntas sugeridas
                  </summary>
                  <div className="mt-2 pb-1">
                    <SuggestedPromptsGrid
                      variant="mobile"
                      prompts={suggestedPrompts}
                      disabled={busy || consultBusy}
                      onSelect={onSuggested}
                    />
                  </div>
                </details>
              ) : null}
              {consultRef ? (
                <p className="rounded-2xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  Referencia {consultRef}.{' '}
                  <Link
                    href={`/e/${publicId}/cuenta/consultas`}
                    className="font-medium underline"
                  >
                    Ver Mis consultas
                  </Link>
                </p>
              ) : null}
              {messages.map((msg, idx) => (
                <div key={`${msg.role}-${idx}`} className="space-y-2">
                  <div
                    className={cn(
                      'max-w-[90%] rounded-2xl px-3 py-2 text-sm',
                      msg.role === 'user'
                        ? 'ml-auto bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-800'
                    )}
                  >
                    {msg.content}
                  </div>
                  {actionsByIdx[idx]?.length
                    ? renderActions(actionsByIdx[idx]!)
                    : null}
                  {productsByIdx[idx]?.length ? (
                    <ul className="mt-2 space-y-2">
                      {productsByIdx[idx]!.map((p) => (
                        <li key={p.id}>
                          <article className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-2.5">
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-slate-400">
                              {p.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={p.imageUrl}
                                  alt=""
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <Package className="h-7 w-7" aria-hidden />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 text-sm font-semibold text-slate-900">
                                {p.name}
                              </p>
                              <p className="mt-0.5 text-sm font-bold text-[#1ABBB3]">
                                {formatKioskProductPrice({
                                  price: p.price,
                                  source: null,
                                })}
                              </p>
                              <Link
                                href={`/e/${publicId}/catalogo?q=${encodeURIComponent(p.name)}`}
                                className="mt-1.5 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1ABBB3] px-3 text-xs font-semibold text-white"
                              >
                                <ShoppingCart className="h-3.5 w-3.5" />
                                Ver / añadir
                              </Link>
                            </div>
                          </article>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ))}
              {error ? (
                <p className="text-sm text-red-700" role="alert">
                  {error}
                </p>
              ) : null}
              {needsAccount ? (
                <p className="text-sm text-slate-600">
                  <Link
                    href={`/e/${publicId}/cuenta/entrar?next=${encodeURIComponent(`/e/${publicId}/catalogo`)}`}
                    className="font-medium text-teal-700 underline"
                  >
                    Entra en Mi cuenta
                  </Link>{' '}
                  para enviar la consulta y volver aquí.
                </p>
              ) : null}

              {consultOpen && pharmacistConsultEnabled ? (
                <div className="space-y-2 rounded-2xl border border-teal-100 bg-teal-50/60 p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold text-teal-900">
                    <Stethoscope className="h-4 w-4" />
                    Consulta al farmacéutico
                  </p>
                  <p className="text-[11px] text-teal-800">
                    Comunicación directa con un profesional de esta farmacia. No
                    se comparte el historial del asistente virtual: solo el
                    mensaje que escribas. No incluyas datos identificativos.
                  </p>
                  {consultHours ? (
                    <p className="text-[11px] font-medium text-teal-900">
                      {consultHours.statusLabel}
                      {consultHours.scheduleText
                        ? ` · ${consultHours.scheduleText}`
                        : ''}
                    </p>
                  ) : null}
                  <p className="text-[11px] text-teal-900/80">
                    {consultHours?.consultHint ??
                      'Tu farmacia responderá a tu consulta en cuanto pueda atenderte. Este servicio no es de atención urgente.'}
                  </p>
                  <textarea
                    value={consultDraft}
                    maxLength={CONSULT_CLIENT_MESSAGE_MAX}
                    rows={3}
                    disabled={consultBusy}
                    placeholder="Describe tu duda de forma general…"
                    className="min-h-[72px] w-full resize-none rounded-2xl border border-teal-200 bg-white px-3 py-2 text-base outline-none focus:border-teal-400"
                    onChange={(e) => setConsultDraft(e.target.value)}
                  />
                  {voiceEnabled && available ? (
                    <VoiceDictationControl
                      disabled={consultBusy}
                      onAudioReady={async (audio) => {
                        const r = await transcribeCustomerAssistantAudioAction({
                          publicId,
                          ...audio,
                        });
                        if (!r.ok) return { ok: false, message: r.message };
                        return { ok: true, text: r.text };
                      }}
                      onTranscript={(text) =>
                        setConsultDraft((prev) =>
                          prev.trim() ? `${prev.trim()} ${text}` : text
                        )
                      }
                      onError={(msg) => setError(msg)}
                    />
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={consultBusy || !consultDraft.trim()}
                      className="inline-flex h-10 items-center rounded-full bg-[#1ABBB3] px-4 text-sm font-semibold text-white disabled:opacity-40"
                      onClick={() => void submitConsult()}
                    >
                      {consultBusy ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Enviar consulta
                    </button>
                    <button
                      type="button"
                      className="text-sm text-slate-600 underline"
                      onClick={() => setConsultOpen(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            <footer
              className="shrink-0 space-y-2 border-t border-slate-100 px-4 pt-3"
              style={{
                paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                {pharmacistConsultEnabled ? (
                  <button
                    type="button"
                    disabled={busy || consultBusy}
                    className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                    onClick={openConsult}
                  >
                    Consultar al farmacéutico
                  </button>
                ) : available ? (
                  <span className="text-xs text-slate-600">
                    Si necesitas atención personalizada, contacta con la farmacia.
                  </span>
                ) : null}
                {pharmacistConsultEnabled ? (
                  <Link
                    href={`/e/${publicId}/cuenta/consultas`}
                    className="text-xs font-medium text-teal-700 underline"
                  >
                    Mis consultas
                  </Link>
                ) : null}
                {voiceEnabled && available && !consultOpen ? (
                  <VoiceDictationControl
                    disabled={busy}
                    onAudioReady={async (audio) => {
                      const r = await transcribeCustomerAssistantAudioAction({
                        publicId,
                        ...audio,
                      });
                      if (!r.ok) return { ok: false, message: r.message };
                      return { ok: true, text: r.text };
                    }}
                    onTranscript={(text) =>
                      setDraft((prev) =>
                        prev.trim() ? `${prev.trim()} ${text}` : text
                      )
                    }
                    onError={(msg) => setError(msg)}
                  />
                ) : null}
              </div>
              {!consultOpen && available ? (
                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    maxLength={ASSISTANT_MAX_USER_CHARS}
                    rows={2}
                    disabled={busy}
                    placeholder="Escribe tu duda… (revisa el dictado antes de enviar)"
                    className="min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 px-3 py-2 text-base outline-none focus:border-slate-400"
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={busy || !draft.trim()}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1ABBB3] text-white disabled:opacity-40"
                    aria-label="Enviar"
                    onClick={() => void sendChat()}
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </div>
              ) : null}
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
