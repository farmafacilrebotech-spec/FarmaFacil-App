'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell, MessageCircle, Package, Volume2, VolumeX } from 'lucide-react';

import { listCustomerPharmacistConsultsAction } from '@/app/e/[publicId]/asistente/consult-actions';
import { refreshCustomerOrdersAction } from '@/app/e/[publicId]/cuenta/pedidos/actions';
import { diffCustomerConsultSoundAlerts } from '@/lib/customer/consults-live';
import {
  consultReplyEventKey,
  loadSoundedEventKeys,
  orderReadyEventKey,
  readCustomerAlertsSoundOn,
  saveSoundedEventKeys,
  writeCustomerAlertsSoundOn,
  type CustomerIncomingAlert,
} from '@/lib/customer/incoming-alerts';
import { LIVE_REFRESH_INTERVALS } from '@/lib/ui/live-refresh';
import {
  bindGlobalNotificationAudioUnlock,
  isNotificationAudioUnlocked,
  playNotificationChime,
  unlockNotificationAudio,
} from '@/lib/ui/notification-chime';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';
import { cn } from '@/lib/utils';

type ConsultSnap = {
  id: string;
  unreadCount: number;
  lastMessageAt?: string | null;
  displayCode: string;
};

/**
 * Escucha centralizada de avisos del área cliente (cualquier pantalla /e/[publicId]).
 * - Contador + banner discreto (sin texto clínico ni productos).
 * - Sonido una sola vez por evento nuevo (respeta silencio y autoplay).
 * - Aislado por publicId (farmacia activa del contexto).
 */
export function CustomerIncomingAlertsHost({
  publicId,
}: {
  publicId: string;
}) {
  const [alerts, setAlerts] = React.useState<CustomerIncomingAlert[]>([]);
  const [soundOn, setSoundOn] = React.useState(true);
  const [audioHint, setAudioHint] = React.useState<string | null>(null);
  const prevConsultsRef = React.useRef<ConsultSnap[] | null>(null);
  const prevOrdersRef = React.useRef<
    Array<{ id: string; status: string; displayNumber: string }> | null
  >(null);
  const primedRef = React.useRef(false);
  const soundedRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    setSoundOn(readCustomerAlertsSoundOn(publicId));
    soundedRef.current = loadSoundedEventKeys(publicId);
    return bindGlobalNotificationAudioUnlock();
  }, [publicId]);

  const onRefresh = React.useCallback(async () => {
    const [consultsRes, ordersRes] = await Promise.all([
      listCustomerPharmacistConsultsAction(publicId),
      refreshCustomerOrdersAction(publicId, { limit: 40, offset: 0 }),
    ]);

    const nextConsults: ConsultSnap[] = consultsRes.ok
      ? consultsRes.consults.map((c) => ({
          id: c.id,
          unreadCount: Math.max(0, c.unreadCount ?? 0),
          lastMessageAt: c.lastMessageAt ?? null,
          displayCode: c.displayCode,
        }))
      : prevConsultsRef.current ?? [];

    const nextOrders = ordersRes.ok
      ? ordersRes.orders.map((o) => ({
          id: o.id,
          status: o.status,
          displayNumber: o.displayNumber,
        }))
      : prevOrdersRef.current ?? [];

    const visual: CustomerIncomingAlert[] = [];
    for (const c of nextConsults) {
      if (c.unreadCount < 1) continue;
      visual.push({
        kind: 'consult_reply',
        eventKey: consultReplyEventKey(c),
        title:
          c.unreadCount === 1
            ? `Nuevo mensaje en ${c.displayCode}`
            : `${c.unreadCount} mensajes nuevos en ${c.displayCode}`,
        href: `/e/${publicId}/cuenta/consultas?consult=${encodeURIComponent(c.id)}`,
      });
    }
    for (const o of nextOrders) {
      if (o.status !== 'ready') continue;
      visual.push({
        kind: 'order_ready',
        eventKey: orderReadyEventKey(o.id, o.status),
        title: `Pedido #${o.displayNumber} listo para recoger`,
        href: `/e/${publicId}/cuenta/pedidos/${o.id}`,
      });
    }
    setAlerts(visual.slice(0, 4));

    const preferSound = readCustomerAlertsSoundOn(publicId);
    setSoundOn(preferSound);

    if (!primedRef.current) {
      primedRef.current = true;
      prevConsultsRef.current = nextConsults;
      prevOrdersRef.current = nextOrders;
      return;
    }

    const newEvents: string[] = [];

    if (consultsRes.ok) {
      const soundAlerts = diffCustomerConsultSoundAlerts({
        previous: prevConsultsRef.current,
        next: nextConsults,
      });
      for (const a of soundAlerts) {
        const snap = nextConsults.find((c) => c.id === a.consultId);
        if (!snap) continue;
        const key = consultReplyEventKey(snap);
        if (!soundedRef.current.has(key)) newEvents.push(key);
      }
    }

    if (ordersRes.ok && prevOrdersRef.current) {
      const prevById = new Map(prevOrdersRef.current.map((o) => [o.id, o]));
      for (const o of nextOrders) {
        if (o.status !== 'ready') continue;
        const prev = prevById.get(o.id);
        if (prev?.status === 'ready') continue;
        const key = orderReadyEventKey(o.id, o.status);
        if (!soundedRef.current.has(key)) newEvents.push(key);
      }
    }

    if (newEvents.length > 0 && preferSound) {
      if (!isNotificationAudioUnlocked()) {
        setAudioHint(
          'Toca la pantalla para activar el sonido de avisos (bloqueo del navegador).'
        );
        void unlockNotificationAudio().then((ok) => {
          if (ok) setAudioHint(null);
        });
      }
      const played = await playNotificationChime();
      if (played) {
        for (const key of newEvents) soundedRef.current.add(key);
        saveSoundedEventKeys(publicId, soundedRef.current);
        setAudioHint(null);
      } else {
        setAudioHint(
          'Toca «Probar sonido» o cualquier punto de la pantalla para activar avisos.'
        );
      }
    }

    prevConsultsRef.current = nextConsults;
    prevOrdersRef.current = nextOrders;
  }, [publicId]);

  useLiveRefresh({
    onRefresh,
    intervalMs: LIVE_REFRESH_INTERVALS.customerConsults,
    enabled: Boolean(publicId),
    runOnMount: true,
  });

  function setSoundPreference(next: boolean) {
    setSoundOn(next);
    writeCustomerAlertsSoundOn(publicId, next);
  }

  async function onTestSound() {
    await unlockNotificationAudio();
    const ok = await playNotificationChime();
    if (ok) {
      setSoundPreference(true);
      setAudioHint('Sonido de avisos activado.');
    } else {
      setAudioHint('No se pudo reproducir. Revisa el silencio del dispositivo.');
    }
  }

  const unreadTotal = alerts.length;

  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setSoundPreference(!soundOn)}
          className="inline-flex items-center gap-1 rounded-full border border-[#C5CCD3]/50 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0B0B0B] dark:border-white/15 dark:bg-white/5 dark:text-white"
          aria-pressed={soundOn}
        >
          {soundOn ? (
            <Volume2 className="h-3.5 w-3.5" aria-hidden />
          ) : (
            <VolumeX className="h-3.5 w-3.5" aria-hidden />
          )}
          Avisos {soundOn ? 'on' : 'off'}
        </button>
        <button
          type="button"
          onClick={() => void onTestSound()}
          className="rounded-full border border-[#C5CCD3]/50 bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-foreground dark:border-white/15"
        >
          Probar sonido
        </button>
        {unreadTotal > 0 ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-[#0B0B0B] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-[#1ABBB3] dark:text-[#0B0B0B]"
            aria-label={`${unreadTotal} avisos activos`}
          >
            <Bell className="h-3 w-3" aria-hidden />
            {unreadTotal > 9 ? '9+' : unreadTotal}
          </span>
        ) : null}
      </div>

      {audioHint ? (
        <p className="text-[11px] text-amber-800 dark:text-amber-200">
          {audioHint}
        </p>
      ) : null}

      {alerts.length > 0 ? (
        <ul className="space-y-2" aria-live="polite">
          {alerts.map((alert) => (
            <li key={alert.eventKey}>
              <Link
                href={alert.href}
                onClick={() => {
                  void unlockNotificationAudio();
                }}
                className={cn(
                  'flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-sm font-medium underline-offset-2 hover:underline',
                  alert.kind === 'consult_reply'
                    ? 'border-teal-200 bg-teal-50 text-teal-950 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-100'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100'
                )}
              >
                {alert.kind === 'consult_reply' ? (
                  <MessageCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#1ABBB3]"
                    aria-hidden
                  />
                ) : (
                  <Package
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden
                  />
                )}
                <span className="min-w-0 flex-1">{alert.title}</span>
                <span className="shrink-0 text-[11px] opacity-80">Abrir →</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
