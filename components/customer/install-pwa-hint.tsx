'use client';

import * as React from 'react';
import { X } from 'lucide-react';

const DISMISS_KEY = 'ff:pwa-install-hint:dismissed';

function detectPlatform(): 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'other';
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

/**
 * Aviso discreto y descartable para añadir FarmaFácil a la pantalla de inicio.
 */
export function InstallPwaHint({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [platform, setPlatform] = React.useState<'ios' | 'android' | 'other'>(
    'other'
  );
  const [standalone, setStandalone] = React.useState(true);
  const [dismissed, setDismissed] = React.useState(true);

  React.useEffect(() => {
    setPlatform(detectPlatform());
    setStandalone(isStandalone());
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === '1');
    } catch {
      setDismissed(false);
    }
  }, []);

  if (standalone || dismissed) return null;

  function onDismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
    setDismissed(true);
  }

  return (
    <div
      className={
        compact
          ? 'relative rounded-2xl border border-[#C5CCD3]/50 bg-white px-3 py-2.5 text-xs text-slate-600 shadow-sm dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
          : 'relative rounded-2xl border border-dashed border-slate-200 bg-white/80 px-4 py-3 text-sm text-slate-600'
      }
    >
      <button
        type="button"
        onClick={onDismiss}
        className="absolute right-2 top-2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-white/10"
        aria-label="Descartar aviso de instalación"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button
        type="button"
        className="w-full pr-6 text-left font-medium text-[#0B0B0B] hover:underline dark:text-white"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        Añadir a pantalla de inicio
        <span className="ml-1 text-[11px] font-normal text-slate-400">
          {open ? '· ocultar' : '· ver cómo'}
        </span>
      </button>
      {open ? (
        <div className="mt-2 space-y-2 pr-4 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          <p>
            Acceso rápido a Mis farmacias desde el navegador (no es App Store
            ni Google Play).
          </p>
          {platform === 'ios' ? (
            <ol className="list-decimal space-y-1 pl-4">
              <li>Safari → Compartir (□↑).</li>
              <li>«Añadir a pantalla de inicio».</li>
            </ol>
          ) : null}
          {platform === 'android' ? (
            <ol className="list-decimal space-y-1 pl-4">
              <li>Chrome → menú ⋮.</li>
              <li>«Instalar aplicación» o «Añadir a pantalla de inicio».</li>
            </ol>
          ) : null}
          {platform === 'other' ? (
            <p>
              Busca «Añadir a pantalla de inicio» o «Instalar» en el menú del
              navegador.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
