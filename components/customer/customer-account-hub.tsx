'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Building2,
  ClipboardList,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  ShoppingBag,
} from 'lucide-react';

import { listCustomerPharmacistConsultsAction } from '@/app/e/[publicId]/asistente/consult-actions';
import { refreshCustomerOrdersAction } from '@/app/e/[publicId]/cuenta/pedidos/actions';
import { customerSignOutAction } from '@/app/e/[publicId]/cuenta/sign-out-action';
import { CustomerAppShell } from '@/components/customer/customer-app-shell';
import { InstallPwaHint } from '@/components/customer/install-pwa-hint';
import { PendingPharmacyBanner } from '@/components/customer/pending-pharmacy-banner';
import { SavePharmacyButton } from '@/components/customer/save-pharmacy-button';
import { collectHubOrderNotices } from '@/lib/customer/account-hub';
import type {
  CustomerOrderSummary,
  CustomerProfile,
} from '@/lib/customer/queries';
import { LIVE_REFRESH_INTERVALS } from '@/lib/ui/live-refresh';
import { useLiveRefresh } from '@/lib/ui/use-live-refresh';
import { cn } from '@/lib/utils';

type Tile = {
  href: string;
  title: string;
  description: string;
  Icon: typeof Package;
  count?: number | null;
  accent?: boolean;
};

function HubTile({ tile }: { tile: Tile }) {
  const { Icon } = tile;
  return (
    <Link
      href={tile.href}
      className={cn(
        'group relative flex min-h-[7.25rem] flex-col justify-between overflow-hidden rounded-2xl border border-[#C5CCD3]/45 bg-white p-3.5 shadow-[0_1px_2px_rgba(11,11,11,0.04)] transition',
        'hover:border-[#1ABBB3]/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1ABBB3]',
        'dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-[#1ABBB3]/40',
        tile.accent && 'ring-1 ring-[#1ABBB3]/25'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1ABBB3]/12 text-[#1ABBB3]">
          <Icon className="h-[1.125rem] w-[1.125rem]" aria-hidden />
        </span>
        {tile.count != null && tile.count > 0 ? (
          <span className="rounded-full bg-[#0B0B0B] px-2 py-0.5 text-[11px] font-semibold text-white dark:bg-[#1ABBB3] dark:text-[#0B0B0B]">
            {tile.count > 99 ? '99+' : tile.count}
          </span>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[#0B0B0B] dark:text-white">
          {tile.title}
        </p>
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
          {tile.description}
        </p>
      </div>
    </Link>
  );
}

export function CustomerAccountHub({
  publicId,
  profile,
  pharmacyLabel,
  pharmacyLogoUrl,
  pharmacySaved,
  showSavePharmacy,
  orders: initialOrders,
  counts,
}: {
  publicId: string;
  profile: CustomerProfile;
  pharmacyLabel: string | null;
  pharmacyLogoUrl?: string | null;
  pharmacySaved: boolean;
  showSavePharmacy: boolean;
  orders: CustomerOrderSummary[];
  counts: {
    pharmacies: number;
    purchases: number;
    consultsPending: number;
    addresses: number;
  };
}) {
  const [orders, setOrders] = React.useState(initialOrders);
  const [consultsPending, setConsultsPending] = React.useState(
    counts.consultsPending
  );

  const onRefresh = React.useCallback(async () => {
    const [ordersRes, consultsRes] = await Promise.all([
      refreshCustomerOrdersAction(publicId, { limit: 50, offset: 0 }),
      listCustomerPharmacistConsultsAction(publicId),
    ]);
    if (ordersRes.ok) setOrders(ordersRes.orders);
    if (consultsRes.ok) {
      setConsultsPending(
        consultsRes.consults.filter(
          (c) =>
            c.status === 'pending' || (c.unreadCount ?? 0) > 0
        ).length
      );
    }
  }, [publicId]);

  useLiveRefresh({
    onRefresh,
    intervalMs: LIVE_REFRESH_INTERVALS.customerConsults,
    runOnMount: false,
  });

  const notices = collectHubOrderNotices(orders);
  const notifCount = notices.ready.length + notices.expressPending.length;

  const tiles: Tile[] = [
    {
      href: '/cuenta/mis-farmacias',
      title: 'Mis farmacias',
      description: 'Farmacias guardadas en tu cuenta',
      Icon: Building2,
      count: counts.pharmacies,
    },
    {
      href: `/e/${publicId}/cuenta/pedidos`,
      title: 'Mis pedidos',
      description: 'Seguimiento y detalle de pedidos',
      Icon: Package,
      count: notices.activeCount,
      accent: notices.ready.length > 0 || notices.expressPending.length > 0,
    },
    {
      href: `/e/${publicId}/cuenta/compras`,
      title: 'Mis compras',
      description: 'Historial de productos adquiridos',
      Icon: ShoppingBag,
      count: counts.purchases,
    },
    {
      href: `/e/${publicId}/cuenta/consultas`,
      title: 'Mis consultas',
      description: 'Conversación directa con el farmacéutico',
      Icon: MessageCircle,
      count: consultsPending,
    },
    {
      href: `/e/${publicId}/cuenta/perfil`,
      title: 'Mi perfil',
      description: 'Datos personales y privacidad',
      Icon: ClipboardList,
    },
    {
      href: `/e/${publicId}/cuenta/direcciones`,
      title: 'Mis direcciones',
      description: 'Direcciones de recogida o envío',
      Icon: MapPin,
      count: counts.addresses,
    },
  ];

  return (
    <CustomerAppShell
      publicId={publicId}
      profile={profile}
      showGreeting
      pharmacyLabel={pharmacyLabel}
      pharmacyLogoUrl={pharmacyLogoUrl}
      notificationCount={notifCount}
      activeNav="cuenta"
      showInstallHint={false}
    >
      <div className="space-y-3">
        <PendingPharmacyBanner />

        {notices.ready.length > 0 || notices.expressPending.length > 0 ? (
          <section className="space-y-2" aria-live="polite">
            {notices.ready.map((o) => (
              <Link
                key={`ready-${o.id}`}
                href={`/e/${publicId}/cuenta/pedidos/${o.id}`}
                className="flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100"
              >
                <span className="min-w-0">
                  <span className="font-semibold">
                    Pedido #{o.displayNumber} listo para recoger
                  </span>
                  {o.pharmacyName ? (
                    <span className="mt-0.5 block text-[11px] opacity-80">
                      {o.pharmacyName}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[11px] font-medium">Ver →</span>
              </Link>
            ))}
            {notices.expressPending.map((o) => (
              <Link
                key={`quote-${o.id}`}
                href={`/e/${publicId}/cuenta/pedidos/${o.id}`}
                className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
              >
                <span className="min-w-0">
                  <span className="font-semibold">
                    Presupuesto #{o.displayNumber} por aceptar
                  </span>
                  {o.pharmacyName ? (
                    <span className="mt-0.5 block text-[11px] opacity-80">
                      {o.pharmacyName}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-[11px] font-medium">Ver →</span>
              </Link>
            ))}
          </section>
        ) : notices.activeCount > 0 ? (
          <Link
            href={`/e/${publicId}/cuenta/pedidos`}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#1ABBB3]/30 bg-[#1ABBB3]/10 px-3.5 py-2.5 text-sm text-[#0B0B0B] dark:border-[#1ABBB3]/25 dark:bg-[#1ABBB3]/10 dark:text-white"
          >
            <span className="font-medium">
              {notices.activeCount === 1
                ? '1 pedido en curso'
                : `${notices.activeCount} pedidos en curso`}
            </span>
            <span className="text-[11px] font-semibold text-[#0B6F6A] dark:text-[#1ABBB3]">
              Ver →
            </span>
          </Link>
        ) : null}

        {showSavePharmacy && pharmacyLabel ? (
          <div className="rounded-2xl border border-[#C5CCD3]/40 bg-white p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
            <SavePharmacyButton
              publicId={publicId}
              pharmacyName={pharmacyLabel}
              initiallySaved={pharmacySaved}
              isAuthenticated
              variant="compact"
            />
          </div>
        ) : null}

        <nav
          aria-label="Secciones de Mi cuenta"
          className="grid grid-cols-2 gap-2.5 sm:gap-3"
        >
          {tiles.map((tile) => (
            <HubTile key={tile.href} tile={tile} />
          ))}
        </nav>

        <InstallPwaHint compact />

        <form action={customerSignOutAction} className="pt-1">
          <input type="hidden" name="publicId" value={publicId} />
          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-[#C5CCD3]/50 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:text-[#0B0B0B] dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Cerrar sesión
          </button>
        </form>

        <p className="px-1 pb-1 text-center text-[10px] leading-relaxed text-slate-400 dark:text-slate-500">
          Tu cuenta FarmaFácil es personal. Visitar el QR de una farmacia no
          comparte tu perfil ni la guarda automáticamente.
          {profile.accountKind === 'both' ? (
            <>
              {' '}
              Cuenta dual: también puedes acceder al área profesional si tienes
              permisos.
            </>
          ) : null}
        </p>
      </div>
    </CustomerAppShell>
  );
}
