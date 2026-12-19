'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell, MessageCircle, Package, Volume2, VolumeX } from 'lucide-react';

import { listGlobalCustomerNoticesAction } from '@/app/cuenta/notice-actions';
import {
  CUSTOMER_ALERTS_GLOBAL_SCOPE,
  loadSoundedEventKeys,
  readCustomerAlertsSoundOn,
  saveSoundedEventKeys,
  writeCustomerAlertsSoundOn,
  type CustomerIncomingAlert,
} from '@/lib/customer/incoming-alerts';
import { LIVE_REFRESH_INTERVALS } from '@/lib/ui/live-refresh';
import {
  bindGlobalNotificationAudioUnlock,
  playNotificationChime,
  unlockNotificationAudio,
} from '@/lib/ui/notification-chime';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';
import { cn } from '@/lib/utils';

type CustomerAlertsContextValue = {
  notices: CustomerIncomingAlert[];
};

const CustomerAlertsContext = React.createContext<CustomerAlertsContextValue>({
  notices: [],
});

export function useCustomerAlertNotices(): CustomerIncomingAlert[] {
  return React.useContext(CustomerAlertsContext).notices;
}

/**
 * Avisos del cliente en cualquier pantalla, también sin farmacia seleccionada.
 * El sonido se intenta en cada aviso nuevo; si el navegador lo bloquea, se
 * reintenta en el siguiente refresco tras un gesto.
 */
export function CustomerIncomingAlertsHost({
  publicId,
  children,
}: {
  publicId?: string | null;
  children: React.ReactNode;
}) {
  const [notices, setNotices] = React.useState<CustomerIncomingAlert[]>([]);
  const primedRef = React.useRef(false);
  const baselineRef = React.useRef<Set<string>>(new Set());
  const soundedRef = React.useRef<Set<string>>(new Set());
  const pendingSoundRef = React.useRef<string[]>([]);

  React.useEffect(() => {
    soundedRef.current = loadSoundedEventKeys(CUSTOMER_ALERTS_GLOBAL_SCOPE);
    return bindGlobalNotificationAudioUnlock();
  }, []);

  const playPending = React.useCallback(async (keys: string[]) => {
    if (keys.length === 0) return;
    if (!readCustomerAlertsSoundOn(CUSTOMER_ALERTS_GLOBAL_SCOPE)) {
      for (const key of keys) baselineRef.current.add(key);
      pendingSoundRef.current = [];
      return;
    }
    const played = await playNotificationChime();
    if (!played) {
      pendingSoundRef.current = keys;
      return;
    }
    for (const key of keys) {
      soundedRef.current.add(key);
      baselineRef.current.add(key);
    }
    pendingSoundRef.current = [];
    saveSoundedEventKeys(CUSTOMER_ALERTS_GLOBAL_SCOPE, soundedRef.current);
  }, []);

  const onRefresh = React.useCallback(async () => {
    const result = await listGlobalCustomerNoticesAction(publicId);
    if (!result.ok) return;
    const next = result.notices;
    setNotices(next);
    const keys = next.map((notice) => notice.eventKey);

    if (!primedRef.current) {
      primedRef.current = true;
      baselineRef.current = new Set(keys);
      return;
    }

    pendingSoundRef.current = pendingSoundRef.current.filter((key) =>
      keys.includes(key)
    );
    const fresh = keys.filter(
      (key) =>
        !baselineRef.current.has(key) && !soundedRef.current.has(key)
    );
    for (const key of keys) {
      if (!fresh.includes(key)) baselineRef.current.add(key);
    }
    if (fresh.length > 0) {
      await playPending(fresh);
    } else if (pendingSoundRef.current.length > 0) {
      await playPending(pendingSoundRef.current);
    }
  }, [playPending, publicId]);

  useLiveRefresh({
    onRefresh,
    intervalMs: LIVE_REFRESH_INTERVALS.customerConsults,
    enabled: true,
    runOnMount: true,
  });

  return (
    <CustomerAlertsContext.Provider value={{ notices }}>
      {children}
    </CustomerAlertsContext.Provider>
  );
}

export function CustomerAlertsBell() {
  const notices = useCustomerAlertNotices();
  const count = notices.length;
  return (
    <Link
      href="/cuenta/mis-farmacias"
      className="relative inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-[#C5CCD3] ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
      aria-label={
        count > 0
          ? `${count} avisos pendientes de leer`
          : 'Avisos'
      }
    >
      <Bell className="h-4 w-4" aria-hidden />
      {count > 0 ? (
        <span className="absolute -right-0.5 -top-0.5 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#1ABBB3] px-0.5 text-[9px] font-bold text-[#0B0B0B]">
          {count > 9 ? '9+' : count}
        </span>
      ) : null}
    </Link>
  );
}

export function CustomerAlertsBanners() {
  const notices = useCustomerAlertNotices();
  const [soundOn, setSoundOn] = React.useState(true);
  const [audioHint, setAudioHint] = React.useState<string | null>(null);

  React.useEffect(() => {
    setSoundOn(readCustomerAlertsSoundOn(CUSTOMER_ALERTS_GLOBAL_SCOPE));
  }, [notices.length]);

  function setSoundPreference(next: boolean) {
    setSoundOn(next);
    writeCustomerAlertsSoundOn(CUSTOMER_ALERTS_GLOBAL_SCOPE, next);
  }

  async function onTestSound() {
    await unlockNotificationAudio();
    const ok = await playNotificationChime();
    setAudioHint(
      ok
        ? 'Sonido de avisos activado.'
        : 'No se pudo reproducir. Revisa el silencio del dispositivo.'
    );
    if (ok) setSoundPreference(true);
  }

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
      </div>
      {audioHint ? (
        <p className="text-[11px] text-amber-800 dark:text-amber-200">
          {audioHint}
        </p>
      ) : null}
      {notices.length > 0 ? (
        <ul className="space-y-2" aria-live="polite">
          {notices.map((alert) => (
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
                    : alert.kind === 'express_quote'
                      ? 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100'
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
                <span className="min-w-0 flex-1">
                  <span className="block">{alert.title}</span>
                  <span className="mt-0.5 block text-[11px] font-normal opacity-80">
                    {alert.pharmacyName}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] opacity-80">Abrir →</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
