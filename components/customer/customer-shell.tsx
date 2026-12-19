import { CustomerAppShell } from '@/components/customer/customer-app-shell';
import { BrandLogo } from '@/components/brand';
import { CustomerAuthLink } from '@/components/customer/customer-auth-link';
import { CustomerPwaRegister } from '@/components/customer/customer-pwa-register';
import type { CustomerAppNavActive } from '@/components/customer/customer-app-shell';
import type { CustomerProfile } from '@/lib/customer/queries';

export function CustomerShell({
  publicId,
  pharmacyLabel,
  pharmacyLogoUrl,
  title,
  subtitle,
  children,
  showInstallHint = true,
  /** `auth`: logo grande centrado (login/registro). */
  variant = 'default',
  profile = null,
  showGreeting = false,
  notificationCount = 0,
  activeNav = 'cuenta',
  showBottomNav = true,
}: {
  publicId?: string | null;
  pharmacyLabel?: string | null;
  pharmacyLogoUrl?: string | null;
  title: string;
  subtitle?: string | null;
  children: React.ReactNode;
  showInstallHint?: boolean;
  variant?: 'default' | 'auth';
  profile?: CustomerProfile | null;
  showGreeting?: boolean;
  notificationCount?: number;
  activeNav?: CustomerAppNavActive;
  showBottomNav?: boolean;
}) {
  const cuentaBase = publicId ? `/e/${publicId}/cuenta` : '/cuenta';
  const catalogHref = publicId
    ? `/e/${publicId}/catalogo`
    : '/cuenta/mis-farmacias';

  if (variant === 'auth') {
    return (
      <div className="relative z-0 flex min-h-[100dvh] min-h-screen items-start justify-center overflow-x-hidden overflow-y-auto bg-[#F7F9FA] px-4 py-6 dark:bg-[#0B0B0B] sm:items-center sm:py-8">
        <CustomerPwaRegister />
        <div className="relative z-10 w-full min-w-0 max-w-[420px] animate-slide-up">
          <div className="mb-6 flex justify-center sm:mb-8">
            <BrandLogo size={112} />
          </div>

          {pharmacyLabel ? (
            <div className="mb-4 flex flex-col items-center gap-2 text-center">
              {pharmacyLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={pharmacyLogoUrl}
                  alt=""
                  width={48}
                  height={48}
                  className="h-12 w-12 rounded-2xl bg-white object-contain shadow-sm ring-1 ring-border"
                />
              ) : null}
              <p className="text-sm font-medium text-foreground dark:text-white">
                {pharmacyLabel}
              </p>
            </div>
          ) : null}

          <div className="relative z-10 w-full">{children}</div>

          <nav
            aria-label="Navegación de cuenta"
            className="relative z-10 mt-6 flex flex-col items-center gap-1 text-center text-sm"
          >
            {publicId ? (
              <CustomerAuthLink
                href={catalogHref}
                className="w-full font-medium text-muted-foreground hover:text-foreground"
              >
                Volver al catálogo
              </CustomerAuthLink>
            ) : (
              <CustomerAuthLink
                href="/cuenta/mis-farmacias"
                className="w-full font-medium text-muted-foreground hover:text-foreground"
              >
                Mis farmacias
              </CustomerAuthLink>
            )}
            <CustomerAuthLink
              href={cuentaBase}
              className="w-full font-medium text-muted-foreground hover:text-foreground"
            >
              Volver a Mi cuenta
            </CustomerAuthLink>
          </nav>
        </div>
      </div>
    );
  }

  return (
    <CustomerAppShell
      publicId={publicId}
      title={title}
      subtitle={subtitle}
      pharmacyLabel={pharmacyLabel}
      pharmacyLogoUrl={pharmacyLogoUrl}
      profile={profile}
      showGreeting={showGreeting}
      notificationCount={notificationCount}
      activeNav={activeNav}
      showInstallHint={showInstallHint}
      showBottomNav={showBottomNav}
    >
      {children}
    </CustomerAppShell>
  );
}
