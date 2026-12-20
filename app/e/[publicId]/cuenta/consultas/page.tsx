import Link from 'next/link';
import { Suspense } from 'react';

import { CustomerAssistantDeeplink } from '@/components/customer/customer-assistant-deeplink';
import { CustomerConsultsLiveList } from '@/components/customer/customer-consults-live-list';
import { CustomerShell } from '@/components/customer/customer-shell';
import { Button } from '@/components/ui/button';
import { listCustomerPharmacistConsults } from '@/lib/kiosk/assistant/consults/customer-portal';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';
import { loadCustomerAssistantRuntimeStatus } from '@/lib/kiosk/assistant/customer-runtime';
import { loadPharmacyPublicContext } from '@/lib/assistant/load-pharmacy-public-context';
import { describePharmacyHours } from '@/lib/assistant/pharmacy-hours';

export const dynamic = 'force-dynamic';

export default async function CustomerConsultasPage({
  params,
}: {
  params: { publicId: string };
}) {
  const publicId = params.publicId;
  const entry = await resolvePublicEntrypoint(publicId);
  const listed = await listCustomerPharmacistConsults(publicId);
  const runtime = await loadCustomerAssistantRuntimeStatus(publicId);
  const canCreateNew =
    runtime.ok && runtime.context.pharmacistConsultEnabled === true;
  const publicContext =
    entry.ok && entry.pharmacyId
      ? await loadPharmacyPublicContext(entry.pharmacyId)
      : null;
  const hours = describePharmacyHours({
    schedule: publicContext?.schedule ?? null,
    timezone: publicContext?.timezone ?? 'Europe/Madrid',
  });

  return (
    <CustomerShell
      publicId={publicId}
      pharmacyLabel={entry.ok ? entry.pharmacyName : null}
      pharmacyLogoUrl={entry.ok ? entry.logoUrl : null}
      title="Mis consultas"
    >
      <Suspense fallback={null}>
        <CustomerAssistantDeeplink />
      </Suspense>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Cargando consultas…</p>
        }
      >
        <CustomerConsultsLiveList
          publicId={publicId}
          pharmacyName={entry.ok ? entry.pharmacyName : null}
          initialConsults={listed.ok ? listed.consults : []}
          initialError={listed.ok ? null : listed.message}
          requiresAccount={!listed.ok && Boolean(listed.requiresAccount)}
          canCreateNew={canCreateNew}
          hours={hours}
        />
      </Suspense>
      <div className="mt-4">
        <Button asChild variant="ghost" className="px-0">
          <Link href={`/e/${publicId}/cuenta`}>← Volver a Mi cuenta</Link>
        </Button>
      </div>
    </CustomerShell>
  );
}
