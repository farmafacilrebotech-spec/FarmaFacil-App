import Link from 'next/link';
import {
  ShoppingCart,
  Users,
  Pill,
  Tag,
  Package,
  QrCode,
} from 'lucide-react';

import type { PharmacyTenantContext } from '@/lib/pharmacies/tenant';
import {
  dashboardOrderSourceLabel,
  dashboardOrderStatusLabel,
} from '@/lib/orders/tenant-dashboard-labels';
import type { PharmacyTenantDashboardStats } from '@/lib/orders/tenant-dashboard-stats';
import { tenantHref } from '@/lib/pharmacies/tenant-nav';
import {
  roleCanManagePharmacyQr,
  roleCanViewPharmacyClients,
} from '@/lib/pharmacies/pharmacy-clients-roles';
import { pharmacyRoleLabel } from '@/lib/pharmacies/role-labels';
import { PageHeader } from '@/components/shared/page-header';
import { KpiCard } from '@/components/shared/kpi-card';
import { EmptyState } from '@/components/shared/empty-state';
import { Card } from '@/components/ui/card';

function formatMoney(amount: number): string {
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'EUR',
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} €`;
  }
}

function formatWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Madrid',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PharmacyTenantDashboard({
  context,
  stats,
}: {
  context: PharmacyTenantContext;
  stats: PharmacyTenantDashboardStats;
}) {
  const pharmacyId = context.pharmacy.id;
  const roleKey = String(context.membership.roleKey);
  const roleLabel = pharmacyRoleLabel(context.membership.roleKey);

  const quickLinks = [
    {
      label: 'Pedidos',
      href: tenantHref(pharmacyId, 'pedidos'),
      icon: ShoppingCart,
    },
    ...(roleCanViewPharmacyClients(roleKey)
      ? [
          {
            label: 'Clientes',
            href: tenantHref(pharmacyId, 'clientes'),
            icon: Users,
          },
        ]
      : []),
    ...(roleCanManagePharmacyQr(roleKey)
      ? [
          {
            label: 'QR de mi farmacia',
            href: tenantHref(pharmacyId, 'qr'),
            icon: QrCode,
          },
        ]
      : []),
    {
      label: 'Catálogo',
      href: tenantHref(pharmacyId, 'catalogo'),
      icon: Pill,
    },
    {
      label: 'Promociones',
      href: tenantHref(pharmacyId, 'promociones'),
      icon: Tag,
    },
  ];

  const clientsValue =
    stats.linkedClients == null ? '—' : String(stats.linkedClients);
  const clientsHint =
    stats.linkedClients == null
      ? 'Dato no disponible'
      : stats.linkedClients === 0
        ? 'Cero clientes vinculados (dato real)'
        : 'Vinculados a esta farmacia';

  const revenueValue =
    stats.farmafacilPaidAmount == null
      ? '—'
      : formatMoney(stats.farmafacilPaidAmount);
  const revenueHint =
    stats.farmafacilPaidAmount == null
      ? 'Dato no disponible'
      : stats.farmafacilPaidAmount === 0
        ? `${stats.farmafacilPaidPeriodLabel} · sin cobros registrados`
        : stats.farmafacilPaidPeriodLabel;

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-8">
      <PageHeader
        title="Dashboard"
        description={`Panel de ${context.pharmacy.name} · ${roleLabel}`}
      />

      <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        Datos aislados de esta farmacia. «Pedidos hoy» ≠ «Pendientes de
        confirmar». Operaciones FarmaFácil = acumulado histórico de pedidos
        cobrados (canales QR / kiosko / online); no incluye ventas ajenas a la
        aplicación.
      </p>

      {stats.partialError ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Algunos indicadores no se han podido actualizar. Revisa pedidos y
          catálogo en sus secciones. «—» indica dato no disponible, no cero.
        </p>
      ) : null}

      <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <KpiCard
          label="Pedidos hoy"
          value={String(stats.ordersToday)}
          hint="Creados hoy (todos los estados)"
          icon="today"
          className="min-w-0"
        />
        <KpiCard
          label="Pendientes de confirmar"
          value={String(stats.pendingOrders)}
          hint="Cualquier día · pendientes de confirmación de la farmacia"
          icon="orders"
          className="min-w-0"
        />
        <KpiCard
          label="Clientes"
          value={clientsValue}
          hint={clientsHint}
          icon="clients"
          className="min-w-0"
        />
        <KpiCard
          label="Productos en catálogo"
          value={String(stats.activeProducts)}
          hint={`${stats.availableWithStock} disponibles con stock · catálogo ${
            stats.catalogMode === 'own' ? 'propio' : 'genérico'
          }`}
          icon="products"
          className="min-w-0"
        />
        <KpiCard
          label="Operaciones FarmaFácil"
          value={revenueValue}
          hint={revenueHint}
          icon="revenue"
          className="min-w-0"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <div className="border-b border-border p-5">
            <h3 className="text-base font-semibold text-foreground">
              Actividad reciente
            </h3>
            <p className="text-xs text-muted-foreground">
              Últimos pedidos de esta farmacia
            </p>
          </div>
          <div className="p-4">
            {stats.recentOrders.length === 0 ? (
              <EmptyState
                icon={Package}
                title="Sin actividad todavía"
                description="Cuando haya pedidos reales de esta farmacia, aparecerán aquí."
              />
            ) : (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {stats.recentOrders.map((o) => (
                  <li key={o.id}>
                    <Link
                      href={`${tenantHref(pharmacyId, 'pedidos')}?order=${encodeURIComponent(o.id)}`}
                      className="flex items-start justify-between gap-3 px-3 py-2.5 text-sm transition hover:bg-muted/40"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">
                          #{o.displayNumber || o.id.slice(0, 8)}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatWhen(o.createdAt)}
                          {dashboardOrderSourceLabel(o.source)
                            ? ` · ${dashboardOrderSourceLabel(o.source)}`
                            : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-medium text-foreground">
                          {dashboardOrderStatusLabel(o.status)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {o.totalAmount == null
                            ? '—'
                            : formatMoney(o.totalAmount)}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="min-w-0 p-5">
          <h3 className="text-base font-semibold text-foreground">
            Accesos rápidos
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Módulos de tu farmacia
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {quickLinks.map((a) => {
              const Icon = a.icon;
              return (
                <Link
                  key={a.href}
                  href={a.href}
                  className="group flex flex-col items-start gap-2 rounded-lg border border-border bg-background p-3.5 transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-soft"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <span className="text-sm font-medium leading-snug text-foreground">
                    {a.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
