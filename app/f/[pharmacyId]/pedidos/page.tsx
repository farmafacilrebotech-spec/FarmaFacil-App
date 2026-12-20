import { Suspense } from 'react';

import { PharmacyOrdersPanel } from '@/components/pharmacy-tenant/pharmacy-orders-panel';
import { PageHeader } from '@/components/shared/page-header';
import { requireOrdersManage, requireOrdersView } from '@/lib/orders/authz';
import { listPharmacyOrderAssignments } from '@/lib/orders/assignment';
import { roleCanSuperviseOrders } from '@/lib/orders/assignment-policy';
import { listPharmacyOrders } from '@/lib/orders/queries';
import { loadPharmacyTenantContext } from '@/lib/pharmacies/tenant';

export const dynamic = 'force-dynamic';

export default async function PharmacyPedidosPage({
  params,
  searchParams,
}: {
  params: { pharmacyId: string };
  searchParams?: { order?: string };
}) {
  const pharmacyId = params.pharmacyId;
  const initialOrderId =
    typeof searchParams?.order === 'string' && searchParams.order.trim()
      ? searchParams.order.trim()
      : null;
  const view = await requireOrdersView(pharmacyId);

  if (!view.ok) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Pedidos"
          description="Pedidos de tu farmacia con estados y detalle"
        />
        <p className="rounded-lg border border-border bg-muted/40 px-4 py-6 text-sm text-muted-foreground">
          {view.error}
        </p>
      </div>
    );
  }

  const [manage, listed, tenant, assignmentBoard] = await Promise.all([
    requireOrdersManage(pharmacyId),
    listPharmacyOrders(pharmacyId, { limit: 80 }),
    loadPharmacyTenantContext(pharmacyId),
    listPharmacyOrderAssignments(pharmacyId),
  ]);

  const pharmacyName =
    tenant.ok && tenant.context.pharmacy.name.trim()
      ? tenant.context.pharmacy.name.trim()
      : 'Farmacia';

  const actorId = view.actorId;
  const roleKey = tenant.ok ? tenant.context.membership.roleKey : null;
  const canSupervise =
    manage.ok &&
    (manage.via === 'platform' || roleCanSuperviseOrders(roleKey));

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Pedidos"
        description="Cola operativa y cobro en mostrador de esta farmacia"
      />

      {!listed.ok ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm text-destructive">
          {listed.error}
        </p>
      ) : (
        <Suspense fallback={null}>
          <PharmacyOrdersPanel
            pharmacyId={pharmacyId}
            pharmacyName={pharmacyName}
            initialOrders={listed.orders}
            canManage={manage.ok}
            canSupervise={canSupervise}
            actorId={actorId}
            members={assignmentBoard.ok ? assignmentBoard.members : []}
            initialOrderId={initialOrderId}
          />
        </Suspense>
      )}
    </div>
  );
}
