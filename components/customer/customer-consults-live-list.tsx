'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, Plus, X } from 'lucide-react';

import {
  appendCustomerPharmacistConsultMessageAction,
  createCustomerPharmacistConsultAction,
  getCustomerPharmacistConsultThreadAction,
  listCustomerPharmacistConsultsAction,
  reopenCustomerPharmacistConsultAction,
  resolveCustomerPharmacistConsultAction,
} from '@/app/e/[publicId]/asistente/consult-actions';
import { ConsultThreadScroller } from '@/components/assistant/consult-thread-scroller';
import { Button } from '@/components/ui/button';
import {
  CONSULT_CLIENT_MESSAGE_MAX,
  consultStatusLabel,
  type PharmacistConsultMessage,
  type PharmacistConsultStatus,
  type PharmacistConsultSummary,
} from '@/lib/kiosk/assistant/consults/types';
import { diffCustomerConsultSoundAlerts } from '@/lib/customer/consults-live';
import { LIVE_REFRESH_INTERVALS } from '@/lib/ui/live-refresh';
import {
  playNotificationChime,
  unlockNotificationAudio,
} from '@/lib/ui/notification-chime';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';
import { cn } from '@/lib/utils';

const CONSULT_SOUND_KEY = (publicId: string) =>
  `ff:customer-consults:${publicId}:sound`;

function formatWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Madrid',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `c-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const STATUS_FILTERS: Array<{
  value: PharmacistConsultStatus | 'all';
  label: string;
}> = [
  { value: 'all', label: 'Todas' },
  { value: 'pending', label: 'Pendiente' },
  { value: 'answered', label: 'Respondida' },
  { value: 'resolved', label: 'Finalizada' },
  { value: 'expired', label: 'Caducada' },
];

export function CustomerConsultsLiveList({
  publicId,
  pharmacyName,
  initialConsults,
  initialError,
  requiresAccount,
}: {
  publicId: string;
  pharmacyName?: string | null;
  initialConsults: PharmacistConsultSummary[];
  initialError: string | null;
  requiresAccount?: boolean;
}) {
  const [consults, setConsults] = React.useState(initialConsults);
  const [error, setError] = React.useState<string | null>(initialError);
  const [needsAccount, setNeedsAccount] = React.useState(
    Boolean(requiresAccount)
  );
  const [filter, setFilter] = React.useState<PharmacistConsultStatus | 'all'>(
    'all'
  );
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [threadOpen, setThreadOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<PharmacistConsultMessage[]>(
    []
  );
  const [draft, setDraft] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [flash, setFlash] = React.useState<string | null>(null);
  const [newOpen, setNewOpen] = React.useState(false);
  const [newDraft, setNewDraft] = React.useState('');
  const [newBusy, setNewBusy] = React.useState(false);
  const draftDirtyRef = React.useRef(false);
  const sendingRef = React.useRef(false);
  const threadPanelRef = React.useRef<HTMLDivElement | null>(null);
  const prevSoundRef = React.useRef<
    Array<{ id: string; unreadCount: number }> | null
  >(null);
  const soundPrimedRef = React.useRef(false);
  const [soundOn, setSoundOn] = React.useState(true);

  React.useEffect(() => {
    try {
      setSoundOn(localStorage.getItem(CONSULT_SOUND_KEY(publicId)) !== '0');
    } catch {
      setSoundOn(true);
    }
  }, [publicId]);

  const visible =
    filter === 'all'
      ? consults
      : consults.filter((c) => c.status === filter);
  const selected = consults.find((c) => c.id === selectedId) ?? null;
  const pharmacyLabel = pharmacyName?.trim() || 'Esta farmacia';

  const refreshList = React.useCallback(async () => {
    const result = await listCustomerPharmacistConsultsAction(publicId);
    if (!result.ok) {
      setError(result.message);
      setNeedsAccount(Boolean(result.requiresAccount));
      return;
    }
    setError(null);
    setNeedsAccount(false);
    const next = result.consults;
    const snap = next.map((c) => ({
      id: c.id,
      unreadCount: Math.max(0, c.unreadCount ?? 0),
    }));
    if (soundPrimedRef.current && soundOn) {
      const alerts = diffCustomerConsultSoundAlerts({
        previous: prevSoundRef.current,
        next: snap,
      });
      if (alerts.length > 0) {
        const played = await playNotificationChime();
        if (!played) {
          setFlash(
            'Hay mensajes nuevos. Activa el sonido tocando la pantalla (bloqueo del navegador).'
          );
        }
      }
    } else {
      soundPrimedRef.current = true;
    }
    prevSoundRef.current = snap;
    setConsults(next);
  }, [publicId, soundOn]);

  const loadThread = React.useCallback(
    async (consultId: string) => {
      const result = await getCustomerPharmacistConsultThreadAction({
        publicId,
        consultId,
        markRead: true,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessages(result.messages);
      setConsults((prev) =>
        prev.map((c) =>
          c.id === consultId
            ? {
                ...c,
                unreadCount: 0,
                status: result.consult.status,
              }
            : c
        )
      );
    },
    [publicId]
  );

  useLiveRefresh({
    onRefresh: async () => {
      if (sendingRef.current || busy || draftDirtyRef.current || newBusy) return;
      await refreshList();
      if (selectedId && threadOpen) {
        await loadThread(selectedId);
      }
    },
    intervalMs: LIVE_REFRESH_INTERVALS.customerConsults,
    enabled: !needsAccount && !busy && !newBusy,
    runOnMount: false,
  });

  React.useEffect(() => {
    if (!selectedId || !threadOpen) return;
    draftDirtyRef.current = false;
    setDraft('');
    void loadThread(selectedId);
  }, [selectedId, threadOpen, loadThread]);

  function openThread(id: string) {
    void unlockNotificationAudio();
    setSelectedId(id);
    setThreadOpen(true);
    setFlash(null);
    setError(null);
    // Escritorio: el panel ya está en el flujo; móvil usa overlay.
    requestAnimationFrame(() => {
      threadPanelRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }

  function closeThread() {
    setThreadOpen(false);
  }

  async function sendFollowUp() {
    if (!selected || sendingRef.current || busy) return;
    const text = draft.trim();
    if (!text) {
      setError('Escribe un mensaje antes de enviarlo.');
      return;
    }
    sendingRef.current = true;
    setBusy(true);
    setFlash(null);
    setError(null);
    try {
      const result = await appendCustomerPharmacistConsultMessageAction({
        publicId,
        consultId: selected.id,
        message: text,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      draftDirtyRef.current = false;
      setDraft('');
      setFlash('Mensaje enviado. Estado: Pendiente de respuesta.');
      await refreshList();
      await loadThread(selected.id);
    } catch {
      setError(
        'No se pudo enviar el mensaje. Se conserva el texto para reintentar.'
      );
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }

  async function finalize() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    const result = await resolveCustomerPharmacistConsultAction({
      publicId,
      consultId: selected.id,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setFlash(result.unchanged ? 'Ya estaba finalizada.' : 'Consulta finalizada.');
    await refreshList();
  }

  async function reopen() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    const result = await reopenCustomerPharmacistConsultAction({
      publicId,
      consultId: selected.id,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setFlash(result.unchanged ? 'Ya estaba abierta.' : 'Consulta reabierta.');
    await refreshList();
    await loadThread(selected.id);
  }

  async function submitNewConsult() {
    if (newBusy) return;
    const text = newDraft.trim();
    if (!text) {
      setError('Escribe tu consulta antes de enviarla.');
      return;
    }
    setNewBusy(true);
    setError(null);
    setFlash(null);
    try {
      const result = await createCustomerPharmacistConsultAction({
        publicId,
        message: text,
        clientRequestId: newRequestId(),
      });
      if (!result.ok) {
        setError(result.message);
        if (result.requiresAccount) setNeedsAccount(true);
        return;
      }
      setNewDraft('');
      setNewOpen(false);
      setFlash(
        `Consulta ${result.consult.displayCode} enviada. Pendiente de respuesta.`
      );
      await refreshList();
      openThread(result.consult.id);
    } catch {
      setError('No se pudo crear la consulta. Se conserva el texto.');
    } finally {
      setNewBusy(false);
    }
  }

  if (error && needsAccount) {
    return (
      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <p className="text-sm text-muted-foreground">{error}</p>
        <Button asChild>
          <Link
            href={`/e/${publicId}/cuenta/entrar?next=${encodeURIComponent(`/e/${publicId}/cuenta/consultas`)}`}
          >
            Iniciar sesión
          </Link>
        </Button>
      </div>
    );
  }

  const canWrite =
    selected != null &&
    selected.status !== 'resolved' &&
    selected.status !== 'expired';

  function renderThreadPanel(opts?: { mobile?: boolean }) {
    if (!selected || !threadOpen) {
      return (
        <div className="hidden rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground lg:block">
          Elige una consulta y pulsa «Continuar conversación» o «Ver
          conversación».
        </div>
      );
    }
    return (
    <div
      ref={opts?.mobile ? undefined : threadPanelRef}
      className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{selected.displayCode}</p>
          <p className="text-xs text-muted-foreground">{pharmacyLabel}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            {consultStatusLabel(selected.status)}
          </span>
          <button
            type="button"
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Cerrar conversación"
            onClick={closeThread}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <ConsultThreadScroller messages={messages} perspective="customer" />

      {canWrite ? (
        <>
          <textarea
            rows={3}
            value={draft}
            disabled={busy}
            maxLength={CONSULT_CLIENT_MESSAGE_MAX}
            placeholder="Escribe un mensaje al farmacéutico…"
            onChange={(e) => {
              draftDirtyRef.current = true;
              setDraft(e.target.value);
            }}
            className="w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#1ABBB3] disabled:opacity-60"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy || !draft.trim()}
              onClick={() => void sendFollowUp()}
            >
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              {busy ? 'Enviando…' : 'Enviar'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || selected.status === 'pending'}
              onClick={() => void finalize()}
            >
              Finalizar
            </Button>
          </div>
          <p className="text-[11px] text-slate-500">
            Solo «Finalizar» cierra la consulta. Mientras esté abierta podéis
            seguir escribiendo en el mismo hilo.
          </p>
        </>
      ) : selected.status === 'resolved' ? (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void reopen()}
        >
          Reabrir conversación
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">
          Esta consulta ya no admite nuevos mensajes.
        </p>
      )}
    </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Mis consultas al farmacéutico
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Comunicación directa con {pharmacyLabel}. Distinto del asistente
            virtual: aquí responde un profesional de la farmacia.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tu farmacia responderá a tu consulta en cuanto pueda atenderte. Este
            servicio no es de atención urgente.
          </p>
        </div>
        <Button
          type="button"
          className="w-full bg-[#1ABBB3] text-white hover:bg-[#0B6F6A] sm:w-auto"
          onClick={() => {
            setNewOpen(true);
            setError(null);
          }}
        >
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          Nueva consulta al farmacéutico
        </Button>
      </header>

      {newOpen ? (
        <div className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-teal-950">
                Nueva consulta al farmacéutico
              </p>
              <p className="mt-1 text-[11px] text-teal-900/80">
                No se comparte el historial del asistente virtual. Solo el
                mensaje que escribas. No es atención urgente.
              </p>
            </div>
            <button
              type="button"
              className="rounded-full p-1 text-teal-800 hover:bg-teal-100"
              aria-label="Cerrar formulario"
              onClick={() => setNewOpen(false)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            rows={4}
            value={newDraft}
            disabled={newBusy}
            maxLength={CONSULT_CLIENT_MESSAGE_MAX}
            placeholder="Describe tu duda de forma general…"
            onChange={(e) => setNewDraft(e.target.value)}
            className="w-full resize-y rounded-xl border border-teal-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#1ABBB3] disabled:opacity-60"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={newBusy || !newDraft.trim()}
              onClick={() => void submitNewConsult()}
            >
              {newBusy ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              {newBusy ? 'Enviando…' : 'Enviar consulta'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={newBusy}
              onClick={() => setNewOpen(false)}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {flash ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {flash}
        </p>
      ) : null}

      {consults.length === 0 && !newOpen ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">
            Aún no has enviado consultas a {pharmacyLabel}.
          </p>
          <Button type="button" variant="outline" onClick={() => setNewOpen(true)}>
            Empezar una consulta
          </Button>
        </div>
      ) : null}

      {consults.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setFilter(f.value)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition',
                  filter === f.value
                    ? 'bg-[#1ABBB3] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.15fr)]">
            <ul className="space-y-2">
              {visible.length === 0 ? (
                <li className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                  No hay consultas con este filtro.
                </li>
              ) : null}
              {visible.map((c) => {
                const active = c.id === selectedId && threadOpen;
                const unread = (c.unreadCount ?? 0) > 0;
                const openable =
                  c.status === 'pending' || c.status === 'answered';
                return (
                  <li key={c.id}>
                    <div
                      className={cn(
                        'w-full rounded-2xl border p-3 text-left shadow-soft transition',
                        active
                          ? 'border-teal-300 bg-teal-50/50'
                          : 'border-border bg-card'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-foreground">
                          {c.displayCode}
                          {unread ? (
                            <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-[#0B0B0B] px-1.5 text-[10px] font-bold text-white">
                              {c.unreadCount}
                            </span>
                          ) : null}
                        </p>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {consultStatusLabel(c.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-600">
                        {pharmacyLabel}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                        {c.lastMessagePreview || c.clientMessage}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {formatWhen(c.lastMessageAt || c.createdAt)}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant={openable ? 'default' : 'outline'}
                          onClick={() => openThread(c.id)}
                        >
                          {openable
                            ? 'Continuar conversación'
                            : 'Ver conversación'}
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Escritorio: panel lateral */}
            <div className="hidden lg:block">{renderThreadPanel()}</div>
          </div>
        </>
      ) : null}

      {/* Móvil / PWA: overlay a pantalla completa (por encima de nav y avisos). */}
      {selected && threadOpen ? (
        <div
          className="fixed inset-0 z-[140] flex flex-col bg-[#F7F9FA] lg:hidden"
          style={{
            height: '100dvh',
            maxHeight: '100dvh',
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
          role="dialog"
          aria-modal="true"
          aria-label={`Conversación ${selected.displayCode}`}
        >
          <div
            className="flex shrink-0 items-center gap-2 border-b border-border bg-white px-3 py-2"
            style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
          >
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-slate-700"
              onClick={closeThread}
            >
              <ArrowLeft className="h-4 w-4" />
              Volver
            </button>
            <p className="truncate text-sm font-semibold">
              {selected.displayCode}
            </p>
            <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              {consultStatusLabel(selected.status)}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {renderThreadPanel({ mobile: true })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
