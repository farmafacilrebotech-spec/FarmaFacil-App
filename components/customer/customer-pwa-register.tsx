'use client';

import * as React from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * Registra el SW del área cliente y avisa cuando hay una versión nueva.
 * «Actualizar» recarga sin reinstalar ni borrar sesión (cookies intactas).
 */
export function CustomerPwaRegister() {
  const [updateReady, setUpdateReady] = React.useState(false);
  const waitingWorkerRef = React.useRef<ServiceWorker | null>(null);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;
    const path = window.location.pathname;
    if (!path.startsWith('/cuenta') && !path.startsWith('/e/')) return;

    let cancelled = false;
    let reg: ServiceWorkerRegistration | null = null;
    let updateInterval: number | null = null;

    function onControllerChange() {
      // Tras skipWaiting + claim, recargar para tomar el JS nuevo.
      window.location.reload();
    }

    function promptIfWaiting(worker: ServiceWorker | null | undefined) {
      if (!worker || worker.state !== 'installed') return;
      if (!navigator.serviceWorker.controller) return;
      waitingWorkerRef.current = worker;
      setUpdateReady(true);
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void reg?.update();
      }
    };

    void (async () => {
      try {
        reg = await navigator.serviceWorker.register('/sw-customer.js', {
          scope: '/',
        });
        if (cancelled) return;

        promptIfWaiting(reg.waiting);

        reg.addEventListener('updatefound', () => {
          const installing = reg?.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed') {
              promptIfWaiting(installing);
            }
          });
        });

        // Comprobar actualizaciones al recuperar foco (PWA instalada).
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);

        navigator.serviceWorker.addEventListener(
          'controllerchange',
          onControllerChange
        );

        // Poll suave de update cada 15 min con pestaña visible.
        updateInterval = window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            void reg?.update();
          }
        }, 15 * 60_000);
      } catch (err) {
        console.warn('[customer-pwa] sw register', err);
      }
    })();

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      if (updateInterval != null) window.clearInterval(updateInterval);
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        onControllerChange
      );
    };
  }, []);

  function applyUpdate() {
    const waiting = waitingWorkerRef.current;
    if (waiting) {
      waiting.postMessage({ type: 'FF_SKIP_WAITING' });
      // controllerchange → reload
      return;
    }
    window.location.reload();
  }

  if (!updateReady) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 z-[130] flex justify-center px-3"
      style={{
        bottom: 'max(5.25rem, calc(env(safe-area-inset-bottom) + 4.25rem))',
      }}
    >
      <div className="flex max-w-lg items-center gap-3 rounded-2xl border border-teal-200 bg-[#0B0B0B] px-3 py-2.5 text-sm text-white shadow-lg">
        <p className="min-w-0 flex-1">
          Nueva versión disponible. Actualiza para ver las últimas mejoras
          (conserva tu sesión).
        </p>
        <button
          type="button"
          onClick={applyUpdate}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1ABBB3] px-3 py-1.5 text-xs font-semibold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Actualizar
        </button>
      </div>
    </div>
  );
}
