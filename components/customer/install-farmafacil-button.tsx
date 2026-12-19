'use client';

import * as React from 'react';
import { Download, Share } from 'lucide-react';

import { Button } from '@/components/ui/button';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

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
 * Acción visible para instalar la PWA cliente.
 * No crea otra aplicación ni cambia start_url, sesión ni datos.
 */
export function InstallFarmafacilButton() {
  const [ready, setReady] = React.useState(false);
  const [standalone, setStandalone] = React.useState(false);
  const [platform, setPlatform] = React.useState<'ios' | 'android' | 'other'>(
    'other'
  );
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [deferred, setDeferred] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [installedNow, setInstalledNow] = React.useState(false);

  React.useEffect(() => {
    setPlatform(detectPlatform());
    setStandalone(isStandalone());
    setReady(true);

    function onPrompt(event: Event) {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    }
    function onInstalled() {
      setInstalledNow(true);
      setDeferred(null);
      setStandalone(true);
    }

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!ready) return null;

  if (standalone || installedNow) {
    return (
      <p className="rounded-2xl border border-[#1ABBB3]/25 bg-[#1ABBB3]/10 px-4 py-3 text-center text-sm text-[#0B6F6A]">
        FarmaFácil ya está instalada en este dispositivo.
      </p>
    );
  }

  async function onInstall() {
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalledNow(true);
      }
      setDeferred(null);
      return;
    }
    setGuideOpen((v) => !v);
  }

  return (
    <div className="space-y-2 rounded-2xl border border-[#C5CCD3]/50 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
      <Button
        type="button"
        className="w-full gap-2 bg-[#1ABBB3] text-white hover:bg-[#159e97]"
        onClick={() => void onInstall()}
      >
        <Download className="h-4 w-4" aria-hidden />
        Instalar FarmaFácil
      </Button>
      {guideOpen ? (
        <div className="space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {platform === 'ios' ? (
            <>
              <p className="flex items-center gap-1.5 font-medium text-[#0B0B0B] dark:text-white">
                <Share className="h-3.5 w-3.5" aria-hidden />
                En iPhone
              </p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>Pulsa Compartir (el cuadrado con la flecha hacia arriba).</li>
                <li>Elige «Añadir a pantalla de inicio».</li>
                <li>Confirma con Añadir.</li>
              </ol>
            </>
          ) : null}
          {platform === 'android' ? (
            <ol className="list-decimal space-y-1 pl-4">
              <li>Abre el menú del navegador.</li>
              <li>Elige «Instalar aplicación» o «Añadir a pantalla de inicio».</li>
            </ol>
          ) : null}
          {platform === 'other' ? (
            <p>
              En el menú del navegador busca «Instalar FarmaFácil» o «Añadir a
              pantalla de inicio».
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-center text-[11px] text-slate-500">
          Acceso directo a tu cuenta, farmacias y pedidos. No es App Store ni
          Google Play.
        </p>
      )}
    </div>
  );
}
