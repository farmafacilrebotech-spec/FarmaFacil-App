'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Loader2,
  MessageCircle,
  Package,
  Send,
  ShoppingCart,
  X,
} from 'lucide-react';

import {
  getCustomerAssistantStatusAction,
  sendCustomerAssistantMessageAction,
  transcribeCustomerAssistantAudioAction,
} from '@/app/e/[publicId]/asistente/actions';
import { VoiceDictationControl } from '@/components/assistant/voice-dictation-control';
import { ScannableQr } from '@/components/kiosk/scannable-qr';
import {
  ASSISTANT_MAX_HISTORY_MESSAGES,
  ASSISTANT_MAX_USER_CHARS,
  type AssistantChatMessage,
  type AssistantProductCard,
  type AssistantReplyAction,
} from '@/lib/kiosk/assistant/types';
import {
  formatKioskProductPrice,
} from '@/lib/kiosk/catalog-display';
import { cn } from '@/lib/utils';

type Props = {
  publicId: string;
  voiceEnabled?: boolean;
};

/**
 * Bottom sheet del asistente en `/e` (mismo motor que kiosko).
 * Dictado opcional: rellena el textarea; el envío es siempre manual.
 */
export function CustomerAssistantSheet({
  publicId,
  voiceEnabled = false,
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [available, setAvailable] = React.useState(false);
  const [gateMessage, setGateMessage] = React.useState<string | null>(null);
  const [welcome, setWelcome] = React.useState('');
  const [assistantName, setAssistantName] = React.useState('Asistente');
  const [pharmacistConsultEnabled, setPharmacistConsultEnabled] =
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

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      const status = await getCustomerAssistantStatusAction(publicId);
      if (cancelled) return;
      setReady(true);
      if (!status.ok) {
        setAvailable(false);
        setGateMessage(status.message);
        return;
      }
      setAvailable(true);
      setAssistantName(status.context.settings.assistantName || 'Asistente');
      setWelcome(
        status.context.settings.welcomeMessage ||
          'Puedo orientarte sobre el catálogo de esta farmacia. No sustituyo al farmacéutico.'
      );
      setPharmacistConsultEnabled(
        status.context.mode === 'contracted' &&
          status.context.pharmacistConsultEnabled === true
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [publicId]);

  if (!ready) {
    return null;
  }

  if (!available) {
    return (
      <div className="fixed bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-4 z-40 max-w-[12rem] rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-md">
        {gateMessage ||
          'El asistente digital no está disponible. Acércate al mostrador.'}
      </div>
    );
  }

  async function send(intent?: 'consult_pharmacist') {
    if (busy) return;
    const text = intent
      ? draft || 'Quiero consultar al farmacéutico.'
      : draft.trim();
    if (!intent && !text) return;
    setBusy(true);
    setError(null);
    setNeedsAccount(false);
    const history = messages.slice(-ASSISTANT_MAX_HISTORY_MESSAGES);
    if (!intent) {
      setMessages((m) => [...m, { role: 'user', content: text }]);
      setDraft('');
    }
    const res = await sendCustomerAssistantMessageAction({
      publicId,
      message: text,
      history,
      intent,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.message);
      if ('requiresAccount' in res && res.requiresAccount) {
        setNeedsAccount(true);
      }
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
  }

  function renderActions(actions: AssistantReplyAction[]) {
    return (
      <ul className="mt-2 flex flex-wrap gap-2">
        {actions.map((action) => {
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
                  disabled={busy}
                  className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800"
                  onClick={() => void send('consult_pharmacist')}
                >
                  {action.label}
                </button>
              </li>
            );
          }
          if (!action.href) return null;
          const external =
            action.href.startsWith('http') ||
            action.href.startsWith('tel:') ||
            action.href.startsWith('https://wa.me');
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

  function renderProductCards(products: AssistantProductCard[]) {
    return (
      <ul className="mt-2 space-y-2">
        {products.map((p) => (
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
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <Link
                    href={`/e/${publicId}/catalogo?q=${encodeURIComponent(p.name)}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#1ABBB3] px-3 text-xs font-semibold text-white"
                  >
                    <ShoppingCart className="h-3.5 w-3.5" />
                    Ver / añadir
                  </Link>
                </div>
              </div>
            </article>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      {/* FAB compacto turquesa, a la izquierda para no tapar carrito/Añadir. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.75rem))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#1ABBB3] text-white shadow-lg shadow-teal-900/20"
        aria-label="Pregunta al asistente"
      >
        <MessageCircle className="h-5 w-5" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div
            className="flex max-h-[min(92dvh,720px)] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            style={{
              paddingTop: 'max(0.25rem, env(safe-area-inset-top))',
              marginBottom: 'env(safe-area-inset-bottom)',
            }}
            role="dialog"
            aria-modal="true"
            aria-label={assistantName}
          >
            <header className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="min-w-0 pr-2">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {assistantName}
                </p>
                <p className="text-[11px] text-slate-500">
                  No sustituye al farmacéutico · no introduzcas datos personales
                </p>
              </div>
              <button
                type="button"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-50"
                aria-label="Cerrar"
                onClick={() => setOpen(false)}
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {gateMessage ? (
                <p className="rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {gateMessage}
                </p>
              ) : null}
              {messages.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  {welcome}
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
                  {productsByIdx[idx]?.length
                    ? renderProductCards(productsByIdx[idx]!)
                    : null}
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
                    href={`/e/${publicId}/cuenta/entrar`}
                    className="font-medium text-teal-700 underline"
                  >
                    Entra en Mi cuenta
                  </Link>{' '}
                  para enviar la consulta al farmacéutico.
                </p>
              ) : null}
            </div>

            <footer
              className="space-y-2 border-t border-slate-100 px-4 py-3"
              style={{
                paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                {pharmacistConsultEnabled ? (
                  <button
                    type="button"
                    disabled={busy}
                    className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                    onClick={() => void send('consult_pharmacist')}
                  >
                    Consultar al farmacéutico
                  </button>
                ) : (
                  <span className="rounded-full border border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                    Consulta en mostrador
                  </span>
                )}
                {voiceEnabled ? (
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
              <div className="flex items-end gap-2">
                <textarea
                  value={draft}
                  maxLength={ASSISTANT_MAX_USER_CHARS}
                  rows={2}
                  disabled={busy}
                  placeholder="Escribe tu duda… (revisa el dictado antes de enviar)"
                  className="min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button
                  type="button"
                  disabled={busy || !draft.trim()}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#1ABBB3] text-white disabled:opacity-40"
                  aria-label="Enviar"
                  onClick={() => void send()}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
              <p className="text-[10px] text-slate-400">
                Si el asistente no está disponible, acércate al mostrador.
              </p>
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
