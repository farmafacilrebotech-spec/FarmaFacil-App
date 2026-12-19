import Link from 'next/link';

import { CustomerAccountHub } from '@/components/customer/customer-account-hub';
import { CustomerShell } from '@/components/customer/customer-shell';
import { EnableCustomerForm } from '@/components/customer/enable-customer-form';
import { Button } from '@/components/ui/button';
import { getCurrentProfile } from '@/lib/auth/platform';
import {
  getCustomerProfile,
  listCustomerAddresses,
  listCustomerOrders,
  listCustomerPurchases,
} from '@/lib/customer/queries';
import {
  isPharmacySaved,
  listSavedPharmacies,
} from '@/lib/customer/saved-pharmacies';
import { listCustomerPharmacistConsults } from '@/lib/kiosk/assistant/consults/customer-portal';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

export default async function CustomerAccountHubPage({
  params,
}: {
  params: { publicId: string };
}) {
  const publicId = params.publicId;
  const entry = await resolvePublicEntrypoint(publicId);
  const pharmacyLabel = entry.ok ? entry.pharmacyName : null;
  const pharmacyLogoUrl = entry.ok ? entry.logoUrl : null;

  const customer = await getCustomerProfile();
  const saved =
    customer.ok && entry.ok ? await isPharmacySaved(publicId) : false;

  const staffNeedsEnable =
    !customer.ok &&
    (customer.code === 'staff_needs_enable' ||
      customer.code === 'not_customer');

  let staffDefaults: {
    firstName?: string | null;
    lastName?: string | null;
    phone?: string | null;
  } = {};
  if (staffNeedsEnable) {
    const { profile } = await getCurrentProfile();
    if (profile) {
      const parts = (profile.fullName ?? '').trim().split(/\s+/);
      staffDefaults = {
        firstName: parts[0] || null,
        lastName: parts.slice(1).join(' ') || null,
      };
    }
  }

  if (!customer.ok) {
    return (
      <CustomerShell
        publicId={publicId}
        pharmacyLabel={pharmacyLabel || null}
        pharmacyLogoUrl={pharmacyLogoUrl}
        title="Mi cuenta"
      >
        <div className="space-y-4">
          {staffNeedsEnable ? (
            <EnableCustomerForm
              publicId={publicId}
              defaultFirstName={staffDefaults.firstName}
              defaultLastName={staffDefaults.lastName}
              defaultPhone={staffDefaults.phone}
            />
          ) : (
            <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
              <p className="text-sm text-muted-foreground">
                Puedes consultar el catálogo sin registrarte. Crea una cuenta
                FarmaFácil para guardar farmacias, pedidos y compras.
              </p>
              <div className="flex flex-col gap-2">
                <Button asChild className="w-full">
                  <Link href={`/e/${publicId}/cuenta/entrar`}>
                    Iniciar sesión
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full">
                  <Link href={`/e/${publicId}/cuenta/registro`}>
                    Crear cuenta
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      </CustomerShell>
    );
  }

  const activePharmacyId = entry.ok ? entry.pharmacyId : null;

  const [ordersRes, pharmaciesRes, purchasesRes, addressesRes, consultsRes] =
    await Promise.all([
      listCustomerOrders({ limit: 50, offset: 0, publicId }),
      listSavedPharmacies(),
      listCustomerPurchases({
        limit: 1,
        offset: 0,
        pharmacyId: activePharmacyId,
      }),
      listCustomerAddresses(),
      listCustomerPharmacistConsults(publicId),
    ]);

  const orders = ordersRes.ok ? ordersRes.orders : [];
  const pharmaciesCount = pharmaciesRes.ok ? pharmaciesRes.items.length : 0;
  const purchasesCount = purchasesRes.ok ? purchasesRes.total : 0;
  const addressesCount = addressesRes.ok ? addressesRes.addresses.length : 0;
  const consultsPending =
    consultsRes.ok
      ? consultsRes.consults.filter((c) => c.status === 'pending').length
      : 0;

  return (
    <CustomerAccountHub
      publicId={publicId}
      profile={customer.profile}
      pharmacyLabel={pharmacyLabel}
      pharmacyLogoUrl={pharmacyLogoUrl}
      pharmacySaved={saved}
      showSavePharmacy={entry.ok}
      orders={orders}
      counts={{
        pharmacies: pharmaciesCount,
        purchases: purchasesCount,
        consultsPending,
        addresses: addressesCount,
      }}
    />
  );
}
