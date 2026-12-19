import { headers } from 'next/headers';

import { StagingStickyOffset } from '@/components/staging/staging-sticky-offset';
import { isStagingAppEnv } from '@/lib/env/staging-runtime-guard';

/**
 * Cinta visible solo en despliegues FF_APP_ENV=staging.
 * No es un control de seguridad: solo evita confusión con producción.
 *
 * En el APK del kiosko (User-Agent con `FarmaFacilKiosk`) ya existe un banner
 * nativo; se oculta el banner web para no duplicarlo.
 *
 * Incluye safe-area superior y publica su altura vía StagingStickyOffset
 * para que la cabecera cliente sticky quede debajo.
 */
export function StagingBanner() {
  if (!isStagingAppEnv()) return null;

  let userAgent = '';
  try {
    userAgent = headers().get('user-agent') ?? '';
  } catch {
    userAgent = '';
  }
  if (/FarmaFacilKiosk/i.test(userAgent)) return null;

  return (
    <>
      {/* Fallback hasta que ResizeObserver mida la cinta (evita solape al hidratar). */}
      <style
        dangerouslySetInnerHTML={{
          __html: ':root{--ff-staging-offset:2.75rem}',
        }}
      />
      <div
        role="status"
        data-staging-banner
        className="sticky top-0 z-[100] border-b border-amber-700/40 bg-amber-500 px-3 py-1.5 text-center text-xs font-semibold tracking-wide text-amber-950"
        style={{
          paddingTop: 'max(0.375rem, env(safe-area-inset-top))',
        }}
      >
        STAGING · FarmaFácil de pruebas · datos ficticios · sin cobros ni envíos
        reales
      </div>
      <StagingStickyOffset />
    </>
  );
}
