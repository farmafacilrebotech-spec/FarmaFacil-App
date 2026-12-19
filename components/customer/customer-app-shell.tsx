import Link from 'next/link';
import { Settings } from 'lucide-react';

import { BrandLogo, PharmacyLogo } from '@/components/brand';
import { CustomerAppChrome } from '@/components/customer/customer-app-chrome';
import {
  CustomerAlertsBell,
  CustomerAlertsBanners,
  CustomerIncomingAlertsHost,
} from '@/components/customer/customer-incoming-alerts-host';
import { CustomerPwaRegister } from '@/components/customer/customer-pwa-register';
import { InstallPwaHint } from '@/components/customer/install-pwa-hint';
import { customerGreetingLabel } from '@/lib/customer/account-hub';
import { shouldMountCustomerIncomingAlerts } from '@/lib/customer/incoming-alerts-gate';
import type { CustomerProfile } from '@/lib/customer/queries';
import { isStagingAppEnv } from '@/lib/env/staging-runtime-guard';
import { isAssistantVoiceDictationEnabled } from '@/lib/assistant/channels';
import { cn } from '@/lib/utils';

export type CustomerAppNavActive =
  | 'catalogo'
  | 'farmacias'
  | 'asistente'
  | 'cuenta'
  | 'none';

/**
 * Chrome común del área cliente autenticada / contexto farmacia.
 * Cabecera corporativa sticky + nav inferior.
 *
 * Sticky (no fixed): permanece en flujo y no tapa el contenido.
 * `top` respeta el banner STAGING (`--ff-staging-offset`).
 * Ancestros con `overflow-x-clip` (no `hidden`) para no romper sticky.
 */
export function CustomerAppShell({
  publicId,
  title,
  subtitle,
  pharmacyLabel,
  pharmacyLogoUrl,
  profile,
  showGreeting = false,
  activeNav = 'cuenta',
  showInstallHint = false,
  showBottomNav = true,
  wide = false,
  headerRight,
  children,
  className,
}: {
  publicId?: string | null;
  title?: string | null;
  subtitle?: string | null;
  pharmacyLabel?: string | null;
  pharmacyLogoUrl?: string | null;
  profile?: CustomerProfile | null;
  /** En Mi cuenta: saludo «Hola, …» / «¡Hola!». */
  showGreeting?: boolean;
  notificationCount?: number;
  activeNav?: CustomerAppNavActive;
  showInstallHint?: boolean;
  showBottomNav?: boolean;
  /** Catálogo / vistas densas en escritorio. */
  wide?: boolean;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const maxW = wide ? 'max-w-6xl' : 'max-w-lg sm:max-w-3xl';
  const cuentaBase = publicId ? `/e/${publicId}/cuenta` : '/cuenta';
  const greeting = profile && showGreeting ? customerGreetingLabel(profile) : null;
  const withBottom = showBottomNav && activeNav !== 'none';
  const staging = isStagingAppEnv();
  const alertsOn = shouldMountCustomerIncomingAlerts({
    publicId,
    hasCustomerProfile: profile != null,
  });

  const body = (
    <div
      className={cn(
        // Sin overflow en el ancestro: overflow-x-* convierte overflow-y en auto
        // y rompe position:sticky respecto al viewport (p. ej. catálogo largo).
        'min-h-[100dvh] min-h-screen bg-[#F7F9FA] dark:bg-[#0B0B0B]',
        className
      )}
    >
      <CustomerPwaRegister />

      <header
        data-testid="customer-app-header"
        className="sticky z-30 border-b border-white/10 bg-[#0B0B0B] text-white"
        style={{ top: 'var(--ff-staging-offset, 0px)' }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 10% -10%, rgba(26,187,179,0.35), transparent 55%), radial-gradient(ellipse 50% 40% at 95% 20%, rgba(197,204,211,0.18), transparent 50%)',
          }}
        />
        <div
          className={cn(
            'relative mx-auto flex w-full items-center gap-2 px-3 pb-2 sm:gap-2.5 sm:px-4',
            // STAGING: safe-area en la cinta naranja → cabecera compacta.
            // Producción / sin cinta: padding con notch.
            staging
              ? 'pt-1'
              : 'pt-[max(0.35rem,env(safe-area-inset-top))]',
            maxW
          )}
        >
          <BrandLogo size={32} showTagline={false} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#C5CCD3]/80 leading-none">
              FarmaFácil
            </p>
            {greeting ? (
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                {pharmacyLabel ? (
                  <PharmacyLogo
                    name={pharmacyLabel}
                    logoUrl={pharmacyLogoUrl}
                    logoColor="#1ABBB3"
                    size={24}
                    rounded="lg"
                    className="shrink-0 bg-white/10 ring-1 ring-white/15"
                  />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold leading-tight">
                    {greeting}
                  </p>
                  {pharmacyLabel ? (
                    <p className="truncate text-[10px] leading-tight text-[#C5CCD3]/85">
                      {pharmacyLabel}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                {pharmacyLabel ? (
                  <>
                    <PharmacyLogo
                      name={pharmacyLabel}
                      logoUrl={pharmacyLogoUrl}
                      logoColor="#1ABBB3"
                      size={24}
                      rounded="lg"
                      className="bg-white/10 ring-1 ring-white/15"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold leading-tight">
                        {pharmacyLabel}
                      </p>
                      {title ? (
                        <p className="truncate text-[10px] leading-tight text-[#C5CCD3]/85">
                          {title}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="truncate text-sm font-semibold leading-tight">
                    {title || 'Mi cuenta'}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerRight}
            {alertsOn ? <CustomerAlertsBell /> : null}
            <Link
              href={publicId ? `/e/${publicId}/cuenta/perfil` : '/cuenta'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-[#C5CCD3] ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
              aria-label={publicId ? 'Ajustes / perfil' : 'Mi cuenta'}
            >
              <Settings className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <main
        className={cn(
          'mx-auto w-full min-w-0 overflow-x-clip px-4 pt-3 sm:pt-4',
          maxW,
          withBottom
            ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom))]'
            : 'pb-8'
        )}
      >
        {subtitle ? (
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        ) : null}
        {showInstallHint ? (
          <div className="mb-3">
            <InstallPwaHint compact />
          </div>
        ) : null}
        {alertsOn ? <CustomerAlertsBanners /> : null}
        {children}
        {!publicId ? (
          <p className="mt-6 text-center text-xs text-slate-400">
            <Link href={cuentaBase} className="hover:underline">
              Mi cuenta
            </Link>
          </p>
        ) : null}
      </main>
    </div>
  );

  const framed = alertsOn ? (
    <CustomerIncomingAlertsHost publicId={publicId}>{body}</CustomerIncomingAlertsHost>
  ) : (
    body
  );

  return (
    <CustomerAppChrome
      publicId={publicId}
      activeNav={activeNav}
      withBottom={withBottom}
      voiceEnabled={isAssistantVoiceDictationEnabled()}
    >
      {framed}
    </CustomerAppChrome>
  );
}
