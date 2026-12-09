import Link from 'next/link';
import { Bell, Settings } from 'lucide-react';

import { BrandLogo, PharmacyLogo } from '@/components/brand';
import { CustomerAccountBottomNav } from '@/components/customer/customer-account-bottom-nav';
import { CustomerPwaRegister } from '@/components/customer/customer-pwa-register';
import { InstallPwaHint } from '@/components/customer/install-pwa-hint';
import {
  customerGreetingLabel,
  customerInitials,
} from '@/lib/customer/account-hub';
import type { CustomerProfile } from '@/lib/customer/queries';
import { cn } from '@/lib/utils';

export type CustomerAppNavActive =
  | 'catalogo'
  | 'farmacias'
  | 'cuenta'
  | 'none';

/**
 * Chrome común del área cliente autenticada / contexto farmacia.
 * Cabecera corporativa + nav inferior (si hay publicId).
 */
export function CustomerAppShell({
  publicId,
  title,
  subtitle,
  pharmacyLabel,
  pharmacyLogoUrl,
  profile,
  showGreeting = false,
  notificationCount = 0,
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
  const initials = profile ? customerInitials(profile) : null;
  const greeting = profile && showGreeting ? customerGreetingLabel(profile) : null;
  const withBottom = showBottomNav && activeNav !== 'none';

  return (
    <div
      className={cn(
        'min-h-[100dvh] min-h-screen overflow-x-clip bg-[#F7F9FA] dark:bg-[#0B0B0B]',
        className
      )}
    >
      <CustomerPwaRegister />

      <header
        className="relative overflow-hidden bg-[#0B0B0B] text-white"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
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
            'relative mx-auto flex w-full items-center gap-3 px-4 pb-3.5 pt-2',
            maxW
          )}
        >
          <BrandLogo size={40} showTagline={false} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#C5CCD3]/80">
              FarmaFácil
            </p>
            {greeting ? (
              <div className="mt-0.5 flex min-w-0 items-center gap-2">
                {initials ? (
                  <span
                    aria-hidden
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1ABBB3]/20 text-xs font-semibold text-[#1ABBB3] ring-1 ring-[#C5CCD3]/35"
                  >
                    {initials}
                  </span>
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold leading-tight">
                    {greeting}
                  </p>
                  {pharmacyLabel ? (
                    <p className="truncate text-[11px] text-[#C5CCD3]/85">
                      {pharmacyLabel}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="mt-0.5 flex min-w-0 items-center gap-2">
                {pharmacyLabel ? (
                  <>
                    <PharmacyLogo
                      name={pharmacyLabel}
                      logoUrl={pharmacyLogoUrl}
                      logoColor="#1ABBB3"
                      size={28}
                      rounded="lg"
                      className="bg-white/10 ring-1 ring-white/15"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold leading-tight">
                        {pharmacyLabel}
                      </p>
                      {title ? (
                        <p className="truncate text-[11px] text-[#C5CCD3]/85">
                          {title}
                        </p>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <p className="truncate text-base font-semibold leading-tight">
                    {title || 'Mi cuenta'}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerRight}
            {publicId ? (
              <>
                <Link
                  href={`/e/${publicId}/cuenta/pedidos`}
                  className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-[#C5CCD3] ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
                  aria-label={
                    notificationCount > 0
                      ? `${notificationCount} avisos de pedidos`
                      : 'Notificaciones de pedidos'
                  }
                >
                  <Bell className="h-[1.125rem] w-[1.125rem]" aria-hidden />
                  {notificationCount > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1ABBB3] px-1 text-[10px] font-bold text-[#0B0B0B]">
                      {notificationCount > 9 ? '9+' : notificationCount}
                    </span>
                  ) : null}
                </Link>
                <Link
                  href={`/e/${publicId}/cuenta/perfil`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-[#C5CCD3] ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
                  aria-label="Ajustes / perfil"
                >
                  <Settings className="h-[1.125rem] w-[1.125rem]" aria-hidden />
                </Link>
              </>
            ) : (
              <Link
                href="/cuenta"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/5 text-[#C5CCD3] ring-1 ring-white/10"
                aria-label="Mi cuenta"
              >
                <Settings className="h-[1.125rem] w-[1.125rem]" aria-hidden />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        className={cn(
          'mx-auto w-full min-w-0 px-4 pt-3 sm:pt-4',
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
        {children}
        {!publicId ? (
          <p className="mt-6 text-center text-xs text-slate-400">
            <Link href={cuentaBase} className="hover:underline">
              Mi cuenta
            </Link>
          </p>
        ) : null}
      </main>

      {withBottom ? (
        <CustomerAccountBottomNav
          publicId={publicId}
          active={
            activeNav === 'catalogo' || activeNav === 'farmacias'
              ? activeNav
              : 'cuenta'
          }
        />
      ) : null}
    </div>
  );
}
