'use client';

import * as React from 'react';
import Link from 'next/link';
import { Loader2, MessageCircle, Send, X } from 'lucide-react';

import {
  getCustomerAssistantStatusAction,
  sendCustomerAssistantMessageAction,
  transcribeCustomerAssistantAudioAction,
} from '@/app/e/[publicId]/asistente/actions';
import { VoiceDictationControl } from '@/components/assistant/voice-dictation-control';
import {
  ASSISTANT_MAX_HISTORY_MESSAGES,
  ASSISTANT_MAX_USER_CHARS,
  type AssistantChatMessage,
  type AssistantProductCard,
} from '@/lib/kiosk/assistant/types';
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
  const [messages, setMessages] = React.useState<AssistantChatMessage[]>([]);
  const [productsByIdx, setProductsByIdx] = React.useState<
    Record<number, AssistantProductCard[]>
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
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 max-w-[14rem] rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-md">
        {gateMessage ||
          'El asistente digital no está disponible. Acércate al mostrador.'}
      </div>
    );
  }

  async function send(intent?: 'consult_pharmacist') {
    if (busy) return;
    const text = intent ? draft || 'Quiero consultar al farmacéutico.' : draft.trim();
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
      if (res.products?.length) {
        setProductsByIdx((prev) => ({
          ...prev,
          [next.length - 1]: res.products!,
        }));
      }
      return next;
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-4 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-lg"
        aria-label="Pregunta al asistente"
      >
        <MessageCircle className="h-4 w-4" />
        Asistente
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div
            className="flex h-[min(92vh,720px)] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
            role="dialog"
            aria-modal="true"
            aria-label={assistantName}
          >
            <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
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
                  {productsByIdx[idx]?.length ? (
                    <ul className="space-y-1.5 pl-1">
                      {productsByIdx[idx]!.map((p) => (
                        <li key={p.id}>
                          <Link
                            href={`/e/${publicId}/catalogo?q=${encodeURIComponent(p.name)}`}
                            className="block rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800"
                          >
                            {p.name}
                            <span className="mt-0.5 block font-normal text-slate-500">
                              Ver en catálogo · precio y stock a confirmar
                            </span>
                          </Link>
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
                    href={`/e/${publicId}/cuenta/entrar`}
                    className="font-medium text-teal-700 underline"
                  >
                    Entra en Mi cuenta
                  </Link>{' '}
                  para enviar la consulta al farmacéutico.
                </p>
              ) : null}
            </div>

            <footer className="space-y-2 border-t border-slate-100 px-4 py-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                  onClick={() => void send('consult_pharmacist')}
                >
                  Consultar al farmacéutico
                </button>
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
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-900 text-white disabled:opacity-40"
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
