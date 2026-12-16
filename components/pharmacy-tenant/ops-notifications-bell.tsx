'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell, Volume2, VolumeX } from 'lucide-react';

import { useOpsNotifications } from '@/components/pharmacy-tenant/ops-notifications-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { OpsNotificationItem } from '@/lib/pharmacy/ops-notifications-shared';
import {
  playNotificationChime,
  unlockNotificationAudio,
} from '@/lib/ui/notification-chime';
import { cn } from '@/lib/utils';

const SOUND_KEY = (pharmacyId: string) =>
  `ff:ops-notif:${pharmacyId}:sound`;
const READ_KEY = (pharmacyId: string) => `ff:ops-notif:${pharmacyId}:readIds`;
/** Ids ya sonados (anti-duplicado entre polls/recargas). */
const SOUNDED_KEY = (pharmacyId: string) =>
  `ff:ops-notif:${pharmacyId}:soundedIds`;

function loadIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function saveIdSet(key: string, ids: Set<string>, max = 120) {
  const trimmed = Array.from(ids).slice(-max);
  localStorage.setItem(key, JSON.stringify(trimmed));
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

/**
 * Campana global: pedidos nuevos + consultas pendientes.
 * Snapshot compartido con el badge (OpsNotificationsProvider).
 */
export function OpsNotificationsBell({ pharmacyId }: { pharmacyId: string }) {
  const { snapshot } = useOpsNotifications();
  const [readIds, setReadIds] = React.useState<Set<string>>(new Set());
  /** Preferencia: on por defecto; solo off si el usuario lo guarda explícitamente. */
  const [soundOn, setSoundOn] = React.useState(true);
  const [soundHint, setSoundHint] = React.useState<string | null>(null);
  const knownIdsRef = React.useRef<Set<string>>(new Set());
  const soundedIdsRef = React.useRef<Set<string>>(new Set());
  const primedRef = React.useRef(false);

  React.useEffect(() => {
    setReadIds(loadIdSet(READ_KEY(pharmacyId)));
    soundedIdsRef.current = loadIdSet(SOUNDED_KEY(pharmacyId));
    try {
      const raw = localStorage.getItem(SOUND_KEY(pharmacyId));
      // Ausente → on (piloto). Solo '0' desactiva.
      setSoundOn(raw !== '0');
    } catch {
      setSoundOn(true);
    }
  }, [pharmacyId]);

  React.useEffect(() => {
    // soundKey permite re-avisar ante un mensaje nuevo en la misma consulta.
    const nextSoundKeys = new Set(
      snapshot.items.map((i) => i.soundKey ?? i.id)
    );
    if (primedRef.current && soundOn) {
      const newcomers: string[] = [];
      for (const item of snapshot.items) {
        const soundKey = item.soundKey ?? item.id;
        if (
          !knownIdsRef.current.has(soundKey) &&
          !readIds.has(item.id) &&
          !soundedIdsRef.current.has(soundKey)
        ) {
          newcomers.push(soundKey);
        }
      }
      if (newcomers.length > 0) {
        void (async () => {
          const played = await playNotificationChime();
          if (played) {
            for (const key of newcomers) soundedIdsRef.current.add(key);
            saveIdSet(SOUNDED_KEY(pharmacyId), soundedIdsRef.current);
            setSoundHint(null);
          } else {
            setSoundHint(
              'Activa el sonido con «Probar» (el navegador bloquea audio automático).'
            );
          }
        })();
      }
    }
    knownIdsRef.current = nextSoundKeys;
    primedRef.current = true;
  }, [snapshot.items, soundOn, readIds, pharmacyId]);

  const unreadItems = snapshot.items.filter((i) => !readIds.has(i.id));
  const unreadCount = unreadItems.length;

  function markAllRead() {
    const next = new Set(readIds);
    for (const item of snapshot.items) next.add(item.id);
    setReadIds(next);
    saveIdSet(READ_KEY(pharmacyId), next);
  }

  function markOneRead(item: OpsNotificationItem) {
    const next = new Set(readIds);
    next.add(item.id);
    setReadIds(next);
    saveIdSet(READ_KEY(pharmacyId), next);
  }

  function setSoundPreference(next: boolean) {
    setSoundOn(next);
    try {
      localStorage.setItem(SOUND_KEY(pharmacyId), next ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  async function onTestSound() {
    await unlockNotificationAudio();
    const ok = await playNotificationChime();
    if (ok) {
      setSoundPreference(true);
      setSoundHint('Sonido activado.');
    } else {
      setSoundHint('No se pudo reproducir. Revisa el silencio del dispositivo.');
    }
  }

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) {
          void unlockNotificationAudio();
          markAllRead();
        }
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 text-muted-foreground"
          aria-label={
            unreadCount > 0
              ? `${unreadCount} avisos sin leer`
              : 'Notificaciones'
          }
          onPointerDown={() => {
            void unlockNotificationAudio();
          }}
        >
          <Bell className="h-[18px] w-[18px]" />
          {unreadCount > 0 ? (
            <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-80 max-w-[calc(100vw-1.5rem)]"
      >
        <DropdownMenuLabel className="flex flex-col gap-2 font-normal">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">Avisos operativos</span>
            <button
              type="button"
              onClick={() => setSoundPreference(!soundOn)}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground underline-offset-2 hover:underline"
            >
              {soundOn ? (
                <Volume2 className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <VolumeX className="h-3.5 w-3.5" aria-hidden />
              )}
              Sonido: {soundOn ? 'on' : 'off'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void onTestSound()}
            className="self-start rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
          >
            Probar sonido
          </button>
          {soundHint ? (
            <p className="text-[11px] leading-snug text-amber-800">{soundHint}</p>
          ) : null}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {snapshot.items.length === 0 ? (
          <p className="px-2 py-3 text-sm text-muted-foreground">
            Sin pedidos ni consultas pendientes.
          </p>
        ) : (
          snapshot.items.map((item) => (
            <DropdownMenuItem key={item.id} asChild>
              <Link
                href={item.href}
                onClick={() => markOneRead(item)}
                className={cn(
                  'flex cursor-default flex-col items-start gap-0.5 py-2',
                  !readIds.has(item.id) && 'bg-amber-50/80'
                )}
              >
                <span className="text-sm font-medium text-foreground">
                  {item.title}
                </span>
                <span className="text-xs text-muted-foreground">
                  {item.subtitle} · {formatWhen(item.createdAt)}
                </span>
              </Link>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <div className="space-y-1 px-2 py-1.5 text-[11px] text-muted-foreground">
          <p>
            Sin leer (campana): {unreadCount} · Pedidos pendientes de
            atención: {snapshot.pendingOrders} · Consultas:{' '}
            {snapshot.pendingConsults}
          </p>
          <p className="leading-snug">
            Marcar como leído no cambia el estado del pedido ni de la
            consulta.
          </p>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
