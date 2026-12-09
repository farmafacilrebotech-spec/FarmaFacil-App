import Link from 'next/link';

import { BrandLogo } from '@/components/brand';
import { CustomerAppShell } from '@/components/customer/customer-app-shell';
import { CustomerAssistantSheet } from '@/components/customer/customer-assistant-sheet';
import { SavePharmacyButton } from '@/components/customer/save-pharmacy-button';
import { PublicCatalogRequestClient } from '@/components/kiosk/public-catalog-request-client';
import {
  isAssistantVoiceDictationEnabled,
  isCustomerAssistantWebEnabled,
} from '@/lib/assistant/channels';
import { getCustomerProfile } from '@/lib/customer/queries';
import { isPharmacySaved } from '@/lib/customer/saved-pharmacies';
import { listPublicCatalog } from '@/lib/kiosk/public-catalog';
import { buildPublicQrCheckoutPrefill } from '@/lib/kiosk/public-qr-customer-link';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';
import { firstNonEmptyPharmacyName } from '@/lib/pharmacies/display-name';

export const dynamic = 'force-dynamic';

/**
 * Catálogo público del QR de farmacia.
 * Respeta catalog_mode. Solicitudes → pharmacy_orders (source=public_qr).
 */
export default async function PublicPharmacyCatalogPage({
  params,
}: {
  params: { publicId: string };
  searchParams?: { q?: string };
}) {
  // Primera página de exploración (A→Z, 60). La búsqueda y «Más resultados» van por
  // server action (RPC 126: nombre/marca/SKU/EAN) sin remount del carrito.
  const [catalog, entry] = await Promise.all([
    listPublicCatalog({
      publicId: params.publicId,
    }),
    resolvePublicEntrypoint(params.publicId),
  ]);
  const customer = await getCustomerProfile();
  const saved = customer.ok
    ? await isPharmacySaved(params.publicId)
    : false;
  const pharmacyLogoUrl = entry.ok ? entry.logoUrl : null;
  // La RPC de catálogo (055) usa pharmacies.name; el entrypoint (098) usa visible_name.
  const pharmacyDisplayName = firstNonEmptyPharmacyName(
    entry.ok ? entry.pharmacyName : null,
    catalog.ok ? catalog.pharmacyName : null
  );
  const checkoutPrefill = customer.ok
    ? buildPublicQrCheckoutPrefill({
        firstName: customer.profile.firstName,
        lastName: customer.profile.lastName,
        fullName: customer.profile.fullName,
        phone: customer.profile.phone,
        email: customer.profile.email,
        privacyAcceptedAt: customer.profile.privacyAcceptedAt,
      })
    : null;

  if (!catalog.ok) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
        <BrandLogo size={80} />
        <div className="mt-8 max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-soft-lg">
          <h1 className="text-xl font-semibold text-foreground">
            Catálogo no disponible
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{catalog.message}</p>
          <Link
            href={`/e/${params.publicId}`}
            className="mt-6 inline-flex text-sm font-medium text-primary hover:underline"
          >
            Volver
          </Link>
        </div>
      </div>
    );
  }

  return (
    <CustomerAppShell
      publicId={params.publicId}
      pharmacyLabel={pharmacyDisplayName}
      pharmacyLogoUrl={pharmacyLogoUrl}
      title="Catálogo"
      profile={customer.ok ? customer.profile : null}
      activeNav="catalogo"
      showInstallHint={false}
      wide
      className="bg-[#F7FAFA]"
    >
      <div className="mb-4 space-y-3">
        <p className="text-xs text-slate-500">
          Precio y disponibilidad a confirmar por tu farmacia.
        </p>
        <div className="max-w-sm">
          <SavePharmacyButton
            publicId={params.publicId}
            pharmacyName={pharmacyDisplayName}
            initiallySaved={saved}
            isAuthenticated={customer.ok}
            variant="compact"
          />
        </div>
      </div>

      <PublicCatalogRequestClient
        publicId={catalog.publicId}
        pharmacyName={pharmacyDisplayName}
        pharmacyLogoUrl={pharmacyLogoUrl}
        catalogMode={catalog.catalogMode}
        note={catalog.note}
        items={catalog.items}
        initialHasMore={catalog.hasMore}
        initialNextOffset={catalog.nextOffset}
        authenticatedPrefill={checkoutPrefill}
        elevateCartAboveBottomNav
      />
      {isCustomerAssistantWebEnabled() ? (
        <CustomerAssistantSheet
          publicId={params.publicId}
          voiceEnabled={isAssistantVoiceDictationEnabled()}
        />
      ) : null}
    </CustomerAppShell>
  );
}
