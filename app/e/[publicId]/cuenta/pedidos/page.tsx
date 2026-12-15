import { CustomerOrdersLiveList } from '@/components/customer/customer-orders-live-list';
import { CustomerShell } from '@/components/customer/customer-shell';
import { listCustomerOrders } from '@/lib/customer/queries';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

export default async function CustomerOrdersPage({
  params,
}: {
  params: { publicId: string };
}) {
  const publicId = params.publicId;
  const entry = await resolvePublicEntrypoint(publicId);
  const pharmacyLabel = entry.ok ? entry.pharmacyName : null;
  const pharmacyLogoUrl = entry.ok ? entry.logoUrl : null;
  await requireCustomerForPublicId(publicId);

  const orders = await listCustomerOrders({ publicId });

  return (
    <CustomerShell
      publicId={publicId}
      pharmacyLabel={pharmacyLabel}
      pharmacyLogoUrl={pharmacyLogoUrl}
      title="Mis pedidos"
      showInstallHint={false}
    >
      <CustomerOrdersLiveList
        publicId={publicId}
        pharmacyLabel={pharmacyLabel}
        initialOrders={orders.ok ? orders.orders : []}
        initialError={orders.ok ? null : orders.error}
        initialHasMore={orders.ok ? orders.hasMore : false}
      />
    </CustomerShell>
  );
}
