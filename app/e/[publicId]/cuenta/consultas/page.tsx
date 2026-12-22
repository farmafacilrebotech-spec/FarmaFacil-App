import Link from 'next/link';
import { Suspense } from 'react';

import { CustomerAssistantDeeplink } from '@/components/customer/customer-assistant-deeplink';
import { CustomerConsultsLiveList } from '@/components/customer/customer-consults-live-list';
import { CustomerShell } from '@/components/customer/customer-shell';
import { Button } from '@/components/ui/button';
import { listCustomerPharmacistConsults } from '@/lib/kiosk/assistant/consults/customer-portal';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

export default async function CustomerConsultasPage({
  params,
}: {
  params: { publicId: string };
}) {
  const publicId = params.publicId;
  const entry = await resolvePublicEntrypoint(publicId);
  const listed = await listCustomerPharmacistConsults(publicId);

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
