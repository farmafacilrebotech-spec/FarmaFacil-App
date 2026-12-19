'use client';

import * as React from 'react';

import {
  LIVE_REFRESH_FOCUS_DEBOUNCE_MS,
  resolveLiveRefreshIntervalMs,
  shouldAcceptLiveRefreshTick,
  shouldRunLiveRefresh,
} from '@/lib/ui/live-refresh';

export type UseLiveRefreshOptions = {
  /** Callback de refresco (server action / fetch). */
  onRefresh: () => void | Promise<void>;
  /**
   * Intervalo base en ms mientras la pestaña está visible.
   * `null` / `0` / `undefined` → solo foco / visibility / pageshow.
   */
  intervalMs?: number | null;
  /** false pausa todo (borrador, busy, idle kiosko). */
  enabled?: boolean;
  /** Ejecutar un tick al montar (default true). */
  runOnMount?: boolean;
  debounceMs?: number;
  /**
   * Si true, alarga el intervalo cuando no hay actividad de usuario
   * (pointer/teclado/scroll) en la pestaña.
   */
  adaptive?: boolean;
};

/**
 * Actualización automática: foco + visibility + pageshow, con polling opcional
 * solo cuando la pestaña es visible. Suspende el timer en segundo plano.
 */
export function useLiveRefresh({
  onRefresh,
  intervalMs = null,
  enabled = true,
  runOnMount = true,
  debounceMs = LIVE_REFRESH_FOCUS_DEBOUNCE_MS,
  adaptive = true,
}: UseLiveRefreshOptions): { refreshNow: () => Promise<void> } {
  const onRefreshRef = React.useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const enabledRef = React.useRef(enabled);
  enabledRef.current = enabled;
  const lastAcceptedRef = React.useRef(0);
  const lastActivityRef = React.useRef(
    typeof Date !== 'undefined' ? Date.now() : 0
  );
  const inFlightRef = React.useRef(false);

  const refreshNow = React.useCallback(async () => {
    if (!enabledRef.current) return;
    if (
      typeof document !== 'undefined' &&
      !shouldRunLiveRefresh({
        visibilityState: document.visibilityState,
        enabled: true,
      })
    ) {
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      await onRefreshRef.current();
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    function markActivity() {
      lastActivityRef.current = Date.now();
    }

    async function tick(force = false) {
      if (cancelled) return;
      if (!enabledRef.current) return;
      if (
        typeof document !== 'undefined' &&
        !shouldRunLiveRefresh({
          visibilityState: document.visibilityState,
          enabled: true,
        })
      ) {
        return;
      }
      const now = Date.now();
      if (
        !force &&
        !shouldAcceptLiveRefreshTick({
          nowMs: now,
          lastAcceptedMs: lastAcceptedRef.current,
          debounceMs,
        })
      ) {
        return;
      }
      lastAcceptedRef.current = now;
      await refreshNow();
    }

    function clearTimer() {
      if (timer != null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    function schedule() {
      clearTimer();
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible'
      ) {
        return;
      }
      const ms = resolveLiveRefreshIntervalMs({
        baseIntervalMs: intervalMs,
        adaptive,
        lastActivityMs: lastActivityRef.current,
        nowMs: Date.now(),
      });
      if (ms == null) return;
      timer = window.setTimeout(() => {
        void tick(true).finally(() => {
          if (!cancelled) schedule();
        });
      }, ms);
    }

    if (runOnMount) {
      void tick(true).finally(() => {
        if (!cancelled) schedule();
      });
    } else {
      schedule();
    }

    function onVisibility() {
      if (document.visibilityState === 'visible') {
        markActivity();
        void tick(false).finally(() => {
          if (!cancelled) schedule();
        });
      } else {
        clearTimer();
      }
    }

    function onFocus() {
      markActivity();
      void tick(false);
    }

    function onPageShow() {
      markActivity();
      void tick(false);
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity);
    window.addEventListener('scroll', markActivity, { passive: true });

    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('scroll', markActivity);
    };
  }, [intervalMs, debounceMs, runOnMount, refreshNow, enabled, adaptive]);

  return { refreshNow };
}
