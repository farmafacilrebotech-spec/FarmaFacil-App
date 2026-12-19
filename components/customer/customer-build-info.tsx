'use client';

import * as React from 'react';

/**
 * Versión/build visible en ajustes para QA (PWA vs web).
 */
export function CustomerBuildInfo() {
  const [label, setLabel] = React.useState<string | null>(null);
  const [standalone, setStandalone] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    setStandalone(
      window.matchMedia('(display-mode: standalone)').matches ||
        // iOS Safari legacy
        Boolean(
          (window.navigator as Navigator & { standalone?: boolean }).standalone
        )
    );
    void (async () => {
      try {
        const res = await fetch('/api/build-info', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          label?: string;
          appEnv?: string;
          buildId?: string;
        };
        if (cancelled) return;
        setLabel(
          data.label ||
            `${data.appEnv ?? 'app'} · ${data.buildId ?? 'unknown'}`
        );
      } catch {
        /* silencioso: no bloquea perfil */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!label) return null;

  return (
    <p
      className="rounded-xl border border-dashed border-border bg-muted/40 px-3 py-2 text-center text-[11px] text-muted-foreground"
      data-testid="customer-build-info"
    >
      Versión app: {label}
      {standalone ? ' · PWA instalada' : ' · Navegador'}
    </p>
  );
}
