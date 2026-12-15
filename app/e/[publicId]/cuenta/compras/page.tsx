import { Suspense } from 'react';

import { CustomerPurchasesList } from '@/components/customer/customer-purchases-list';
import { CustomerShell } from '@/components/customer/customer-shell';
import { listCustomerPurchases } from '@/lib/customer/queries';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

function periodToRange(period: string): {
  from: string | null;
  to: string | null;
} {
  const now = new Date();
  if (period === '30d') {
    const from = new Date(now);
    from.setDate(from.getDate() - 30);
    return { from: from.toISOString(), to: null };
  }
  if (period === '90d') {
    const from = new Date(now);
    from.setDate(from.getDate() - 90);
    return { from: from.toISOString(), to: null };
  }
  if (period === 'year') {
    const from = new Date(now.getFullYear(), 0, 1);
    return { from: from.toISOString(), to: null };
  }
  return { from: null, to: null };
}

export default async function CustomerComprasPage({
  params,
  searchParams,
}: {
  params: { publicId: string };
  searchParams?: { q?: string; pharmacy?: string; period?: string };
}) {
  const publicId = params.publicId;
  const entry = await resolvePublicEntrypoint(publicId);
  await requireCustomerForPublicId(publicId);

  const q = String(searchParams?.q ?? '').trim();
  // Ámbito por farmacia activa: query ?pharmacy= solo si coincide; si no, activa.
  const requestedPharmacyId = String(searchParams?.pharmacy ?? '').trim();
  const activePharmacyId = entry.ok ? entry.pharmacyId : null;
  const pharmacyId =
    requestedPharmacyId &&
    (!activePharmacyId || requestedPharmacyId === activePharmacyId)
      ? requestedPharmacyId
      : activePharmacyId || requestedPharmacyId || '';
  const period = String(searchParams?.period ?? 'all').trim() || 'all';
  const range = periodToRange(period);

  const listed = await listCustomerPurchases({
    limit: 50,
    offset: 0,
    q: q || null,
    pharmacyId: pharmacyId || null,
    from: range.from,
    to: range.to,
  });

  return (
    <CustomerShell
      publicId={publicId}
      pharmacyLabel={entry.ok ? entry.pharmacyName : null}
      pharmacyLogoUrl={entry.ok ? entry.logoUrl : null}
      title="Mis compras"
      showInstallHint={false}
    >
      <Suspense fallback={<p className="text-sm text-muted-foreground">Cargando…</p>}>
        <CustomerPurchasesList
          publicId={publicId}
          initialPurchases={listed.ok ? listed.purchases : []}
          initialPharmacies={listed.ok ? listed.pharmacies : []}
          initialTotal={listed.ok ? listed.total : 0}
          initialHasMore={listed.ok ? listed.hasMore : false}
          initialError={listed.ok ? null : listed.error}
          initialQ={q}
          initialPharmacyId={pharmacyId}
          initialPeriod={period}
        />
      </Suspense>
    </CustomerShell>
  );
}
