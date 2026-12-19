'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MessageCircle } from 'lucide-react';

import { listCustomerPharmacistConsultsAction } from '@/app/e/[publicId]/asistente/consult-actions';
import { diffCustomerConsultSoundAlerts } from '@/lib/customer/consults-live';
import { LIVE_REFRESH_INTERVALS } from '@/lib/ui/live-refresh';
import {
  playNotificationChime,
  unlockNotificationAudio,
} from '@/lib/ui/notification-chime';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';

const CONSULT_SOUND_KEY = (publicId: string) =>
  `ff:customer-consults:${publicId}:sound`;

/**
 * Aviso discreto de respuestas nuevas del farmacéutico en otras secciones.
 * No muestra el contenido sanitario; solo el contador y enlace a Mis consultas.
 * CON-05: aviso sonoro ante incremento de unread (respeta silencio).
 */
export function CustomerConsultReplyBanner({ publicId }: { publicId: string }) {
  const pathname = usePathname();
  const onConsultas = pathname?.includes('/cuenta/consultas') ?? false;
  const [unread, setUnread] = React.useState(0);
  const prevSnapRef = React.useRef<
    Array<{ id: string; unreadCount: number }> | null
  >(null);
  const primedRef = React.useRef(false);

  const onRefresh = React.useCallback(async () => {
    if (onConsultas) return;
    const result = await listCustomerPharmacistConsultsAction(publicId);
    if (!result.ok) return;
    const snap = result.consults.map((c) => ({
      id: c.id,
      unreadCount: Math.max(0, c.unreadCount ?? 0),
    }));
    const next = snap.reduce((acc, c) => acc + c.unreadCount, 0);
    setUnread(next);

    let soundOn = true;
    try {
      soundOn = localStorage.getItem(CONSULT_SOUND_KEY(publicId)) !== '0';
    } catch {
      soundOn = true;
    }
    if (primedRef.current && soundOn) {
      const alerts = diffCustomerConsultSoundAlerts({
        previous: prevSnapRef.current,
        next: snap,
      });
      if (alerts.length > 0) {
        void playNotificationChime();
      }
    } else {
      primedRef.current = true;
    }
    prevSnapRef.current = snap;
  }, [publicId, onConsultas]);

  useLiveRefresh({
    onRefresh,
    intervalMs: LIVE_REFRESH_INTERVALS.customerConsults,
    enabled: !onConsultas,
    runOnMount: true,
  });

  if (onConsultas || unread < 1) return null;

  return (
    <div
      className="mb-3 rounded-2xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-sm text-teal-950"
      role="status"
      aria-live="polite"
    >
      <Link
        href={`/e/${publicId}/cuenta/consultas`}
        className="flex items-center gap-2 font-medium underline-offset-2 hover:underline"
        onClick={() => {
          void unlockNotificationAudio();
        }}
      >
        <MessageCircle className="h-4 w-4 shrink-0 text-[#1ABBB3]" aria-hidden />
        <span>
          Tienes {unread} mensaje{unread === 1 ? '' : 's'} nuevo
          {unread === 1 ? '' : 's'} del farmacéutico. Abrir Mis consultas
        </span>
      </Link>
    </div>
  );
}
