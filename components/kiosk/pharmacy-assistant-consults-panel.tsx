'use client';

import * as React from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { ConsultThreadScroller } from '@/components/assistant/consult-thread-scroller';
import {
  getPharmacyAssistantConsultThreadAction,
  getPharmacyAssistantPendingConsultCountAction,
  listPharmacyAssistantConsultsAction,
  reopenPharmacyAssistantConsultAction,
  replyPharmacyAssistantConsultAction,
  resolvePharmacyAssistantConsultAction,
} from '@/app/f/[pharmacyId]/asistente/consultas/actions';
import { useOpsNotifications } from '@/components/pharmacy-tenant/ops-notifications-provider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  CONSULT_DASHBOARD_POLL_MS,
  consultStatusLabel,
  type PharmacistConsultMessage,
  type PharmacistConsultStatus,
  type PharmacistConsultSummary,
} from '@/lib/kiosk/assistant/consults/types';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';
import { cn } from '@/lib/utils';

const STATUS_FILTERS: Array<{
  value: PharmacistConsultStatus | 'all';
  label: string;
}> = [
  { value: 'all', label: 'Todas' },
  { value: 'pending', label: 'Pend. respuesta' },
  { value: 'answered', label: 'Respondidas' },
  { value: 'resolved', label: 'Finalizadas' },
  { value: 'expired', label: 'Caducadas' },
];

function statusBadgeClass(status: PharmacistConsultStatus): string {
  switch (status) {
    case 'pending':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'answered':
      return 'bg-sky-50 text-sky-900 border-sky-200';
    case 'resolved':
      return 'bg-emerald-50 text-emerald-900 border-emerald-200';
    case 'expired':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return '';
  }
}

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

export function PharmacyAssistantConsultsPanel({
  pharmacyId,
  initialConsults,
  initialPendingCount,
  canManage,
}: {
  pharmacyId: string;
  initialConsults: PharmacistConsultSummary[];
  initialPendingCount: number;
  canManage: boolean;
}) {
  const [consults, setConsults] = React.useState(initialConsults);
  const [pendingCount, setPendingCount] = React.useState(initialPendingCount);
  const [filter, setFilter] = React.useState<PharmacistConsultStatus | 'all'>(
    'pending'
  );
  const [selectedId, setSelectedId] = React.useState<string | null>(
    initialConsults.find((c) => c.status === 'pending')?.id ??
      initialConsults[0]?.id ??
      null
  );
  const [messages, setMessages] = React.useState<PharmacistConsultMessage[]>(
    []
  );
  const [reply, setReply] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const replyDirtyRef = React.useRef(false);
  const { refresh: refreshOps } = useOpsNotifications();

  const visible =
    filter === 'all' ? consults : consults.filter((c) => c.status === filter);
  // Detalle desde la lista completa: tras responder (pending→answered)
  // el filtro «Pend. respuesta» no debe desmontar el hilo.
  const selected = consults.find((c) => c.id === selectedId) ?? null;
  const sendingRef = React.useRef(false);

  const refresh = React.useCallback(async (opts?: { clearError?: boolean }) => {
    if (opts?.clearError) setError(null);
    const [listed, counted] = await Promise.all([
      listPharmacyAssistantConsultsAction(pharmacyId, { limit: 80 }),
      getPharmacyAssistantPendingConsultCountAction(pharmacyId),
    ]);
    if (!listed.ok) {
      setError(listed.error);
      return;
    }
    setConsults(listed.consults);
    if (counted.ok) setPendingCount(counted.count);
    // Alinea menú lateral / campana con la bandeja (misma fuente pending).
    void refreshOps();
  }, [pharmacyId, refreshOps]);

  const loadThread = React.useCallback(
    async (consultId: string) => {
      const result = await getPharmacyAssistantConsultThreadAction(
        pharmacyId,
        consultId,
        { markRead: true }
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setMessages(result.messages);
      setConsults((prev) =>
        prev.map((c) =>
          c.id === consultId
            ? { ...c, unreadCount: 0, status: result.consult.status }
            : c
        )
      );
    },
    [pharmacyId]
  );

  useLiveRefresh({
    onRefresh: async () => {
      if (sendingRef.current || busy || replyDirtyRef.current) return;
      await refresh();
      if (selectedId) await loadThread(selectedId);
    },
    intervalMs: CONSULT_DASHBOARD_POLL_MS,
    enabled: !busy,
    runOnMount: false,
  });

  React.useEffect(() => {
    // Solo auto-seleccionar si no hay selección o la actual ya no existe.
    if (selectedId && consults.some((c) => c.id === selectedId)) return;
    const next =
      visible.find((c) => c.status === 'pending')?.id ??
      visible[0]?.id ??
      consults[0]?.id ??
      null;
    setSelectedId(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, consults.map((c) => c.id).join('|')]);

  React.useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    // No vaciar el borrador en cada remount de loadThread: solo al cambiar de consulta.
    replyDirtyRef.current = false;
    setReply('');
    setMessage(null);
    void loadThread(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al cambiar id
  }, [selectedId]);

  async function sendReply() {
    if (!selected || !canManage) {
      setError('No se puede enviar: selecciona una consulta abierta.');
      return;
    }
    const text = reply.trim();
    if (!text) {
      setError('Escribe un mensaje antes de enviarlo.');
      return;
    }
    if (sendingRef.current || busy) return;
    sendingRef.current = true;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const result = await replyPharmacyAssistantConsultAction({
        pharmacyId,
        consultId: selected.id,
        reply: text,
      });
      if (!result.ok) {
        // Conservar el texto escrito ante error.
        setError(result.error);
        return;
      }
      replyDirtyRef.current = false;
      setReply('');
      // Mantener la conversación visible aunque salga del filtro pending.
      setConsults((prev) =>
        prev.map((c) =>
          c.id === selected.id ? { ...c, status: result.status } : c
        )
      );
      if (filter === 'pending') setFilter('all');
      setMessage(
        result.late
          ? 'Mensaje guardado (ventana kiosko vencida). En portal se conserva.'
          : 'Mensaje enviado. La consulta sigue abierta hasta finalizarla.'
      );
      await refresh();
      await loadThread(selected.id);
    } catch {
      setError('No se pudo enviar el mensaje. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }

  async function markResolved() {
    if (!selected || !canManage) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    const result = await resolvePharmacyAssistantConsultAction({
      pharmacyId,
      consultId: selected.id,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage(
      result.unchanged ? 'Ya estaba finalizada.' : 'Consulta finalizada.'
    );
    await refresh();
  }

  async function reopen() {
    if (!selected || !canManage) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    const result = await reopenPharmacyAssistantConsultAction({
      pharmacyId,
      consultId: selected.id,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setMessage(result.unchanged ? 'Ya estaba abierta.' : 'Consulta reabierta.');
    await refresh();
    await loadThread(selected.id);
  }

  const canWrite =
    canManage &&
    selected != null &&
    selected.status !== 'resolved' &&
    selected.status !== 'expired';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold text-foreground">Bandeja</h2>
          {pendingCount > 0 ? (
            <Badge className="bg-amber-500 text-white hover:bg-amber-500">
              {pendingCount} pendiente{pendingCount === 1 ? '' : 's'}
            </Badge>
          ) : (
            <Badge variant="outline">Sin pendientes</Badge>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refresh()}
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          Actualizar
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            className={cn(
              'rounded-full border px-3 py-1 text-sm',
              filter === f.value
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border text-muted-foreground hover:bg-muted/50'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {message}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {visible.length === 0 ? (
              <li className="px-4 py-8 text-sm text-muted-foreground">
                No hay consultas en este filtro.
              </li>
            ) : (
              visible.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={cn(
                      'flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-muted/40',
                      selectedId === c.id && 'bg-muted/60'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {c.displayCode}
                        {(c.unreadCount ?? 0) > 0 ? (
                          <span className="ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">
                            {c.unreadCount}
                          </span>
                        ) : null}
                      </span>
                      <Badge
                        variant="outline"
                        className={statusBadgeClass(c.status)}
                      >
                        {consultStatusLabel(c.status)}
                      </Badge>
                    </div>
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {c.lastMessagePreview || c.clientMessage}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatWhen(c.lastMessageAt || c.createdAt)}
                    </p>
                  </button>
                </li>
              ))
            )}
          </ul>
        </Card>

        <Card className="space-y-4 p-4">
          {!selected ? (
            <p className="text-sm text-muted-foreground">
              Selecciona una consulta para ver la conversación.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">
                    {selected.displayCode}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {selected.channel === 'customer_portal'
                      ? 'Área cliente'
                      : 'Kiosko (legado)'}{' '}
                    · {formatWhen(selected.createdAt)}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={statusBadgeClass(selected.status)}
                >
                  {consultStatusLabel(selected.status)}
                </Badge>
              </div>

              <ConsultThreadScroller
                messages={messages}
                perspective="pharmacy"
              />

              <div>
                <label
                  htmlFor="consult-reply"
                  className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground"
                >
                  Nuevo mensaje
                </label>
                <textarea
                  id="consult-reply"
                  rows={4}
                  value={reply}
                  disabled={!canWrite || busy}
                  onChange={(e) => {
                    replyDirtyRef.current = true;
                    setReply(e.target.value);
                  }}
                  maxLength={2000}
                  placeholder="Respuesta clara y breve. Evita datos personales."
                  className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
                />
              </div>

              {error ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              {message ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  {message}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={!canWrite || busy || !reply.trim()}
                  onClick={() => void sendReply()}
                  aria-busy={busy}
                >
                  {busy ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  {busy ? 'Enviando…' : 'Enviar mensaje'}
                </Button>
                {selected.status === 'resolved' ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canManage || busy}
                    onClick={() => void reopen()}
                  >
                    Reabrir
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      !canManage || busy || selected.status === 'expired'
                    }
                    onClick={() => void markResolved()}
                    title="Finaliza la consulta sin enviar otro mensaje"
                  >
                    Finalizar
                  </Button>
                )}
              </div>
              {canManage &&
              selected.status !== 'resolved' &&
              selected.status !== 'expired' ? (
                <p className="text-xs text-muted-foreground">
                  «Finalizar» cierra la consulta sin necesidad de escribir otro
                  mensaje. El historial se conserva y podrás reabrirla después.
                </p>
              ) : null}

              {!canManage ? (
                <p className="text-sm text-muted-foreground">
                  Solo puedes consultar. Se necesita permiso de farmacéutico
                  para responder.
                </p>
              ) : null}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
