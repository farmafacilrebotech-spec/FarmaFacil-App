import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

import {
  getPharmacyById,
  listActivePlans,
  listPharmacyMembers,
  listPharmacyRoles,
} from '@/lib/pharmacies/queries';
import {
  getLaunch2027SeatsSummary,
  getPharmacyLaunchSeatDetail,
  listLaunchSeatEvents,
} from '@/lib/pharmacies/launch-seats';
import {
  getCurrentProfile,
  hasPlatformSuperAdminRole,
} from '@/lib/auth/platform';
import { listPharmacyProducts } from '@/lib/pharmacies/products';
import {
  getPharmacyCatalogMode,
  pharmacyHasMasterCatalogProjection,
} from '@/lib/pharmacies/catalog-mode';
import { listPharmacyKioskDevices } from '@/lib/kiosk/devices';
import { getPharmacyKioskEntitlement } from '@/lib/kiosk/entitlement';
import { getPharmacyAssistantEntitlement } from '@/lib/kiosk/assistant/entitlement';
import { getPharmacyAssistantUsageCurrentMonth } from '@/lib/kiosk/assistant/settings';
import { loadOrEnsurePharmacyHomeEntrypoint } from '@/lib/pharmacies/pharmacy-home-entrypoint';
import { isStagingQrEnvironment } from '@/lib/pharmacies/print-entrypoint-url';
import { canGeneratePharmacyMaterials } from '@/lib/pharmacies/pharmacy-materials-access';
import { PharmacyDetailClient } from '@/components/pharmacies/pharmacy-detail-client';
import { buildPharmacyUsersCapabilities } from '@/lib/pharmacies/membership-capabilities';
import { requireOrdersView } from '@/lib/orders/authz';
import { listPharmacyOrders } from '@/lib/orders/queries';
import type { PharmacyOrderSummary } from '@/lib/orders/types';
import { listSaCustomersForPharmacy } from '@/lib/platform/sa-customers';
import type { SaCustomerRow } from '@/lib/platform/sa-customers';
import {
  isAssistantVoiceDictationEnabled,
  isCustomerAssistantWebEnabled,
} from '@/lib/assistant/channels';
import { getAssistantOpenAiConfig } from '@/lib/kiosk/assistant/config';
import {
  getPharmacyBillingProfile,
  listPharmacyBillingAudit,
  canWritePharmacyBilling,
} from '@/lib/pharmacies/billing-profile-queries';
import { mapBillingRow } from '@/lib/pharmacies/billing-profile';
import { listInvoiceDraftsForPharmacy } from '@/lib/commercial/invoice-draft-queries';
import { listCommercialQuotesForPharmacy } from '@/lib/commercial/quote-queries';
import {
  issuerLegalCompleteness,
  loadCurrentIssuerProfile,
} from '@/lib/issuer/platform-issuer';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const PHARMACY_TABS = [
  'general',
  'personalizacion',
  'comercial',
  'contrato',
  'facturacion',
  'usuarios',
  'catalogo',
  'qr',
  'kiosko',
  'asistente',
  'clientes',
  'pedidos',
  'actividad',
] as const;

export default async function PharmacyDetailPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { tab?: string };
}) {
  const pharmacyId = params.id;
  const tabParam = (searchParams?.tab || '').trim();
  const initialTab = (PHARMACY_TABS as readonly string[]).includes(tabParam)
    ? tabParam
    : 'general';

  const [
    pharmacy,
    plans,
    launchSeats,
    launchSeatDetail,
    launchSeatEvents,
    members,
    roles,
    catalog,
    catalogMode,
    hasMasterProjection,
    kiosk,
    kioskEnt,
    assistantEnt,
    assistantUsage,
    profileResult,
    homeQr,
    ordersView,
    customersResult,
    ordersListed,
  ] = await Promise.all([
    getPharmacyById(pharmacyId),
    listActivePlans(),
    getLaunch2027SeatsSummary(pharmacyId),
    getPharmacyLaunchSeatDetail(pharmacyId),
    listLaunchSeatEvents(30, pharmacyId),
    listPharmacyMembers(pharmacyId),
    listPharmacyRoles(),
    listPharmacyProducts(pharmacyId, { status: 'all', page: 1, pageSize: 50 }),
    getPharmacyCatalogMode(pharmacyId),
    pharmacyHasMasterCatalogProjection(pharmacyId),
    listPharmacyKioskDevices(pharmacyId),
    getPharmacyKioskEntitlement(pharmacyId),
    getPharmacyAssistantEntitlement(pharmacyId),
    getPharmacyAssistantUsageCurrentMonth(pharmacyId),
    getCurrentProfile(),
    loadOrEnsurePharmacyHomeEntrypoint(pharmacyId),
    requireOrdersView(pharmacyId),
    listSaCustomersForPharmacy(pharmacyId, 100),
    listPharmacyOrders(pharmacyId, { limit: 80 }),
  ]);

  if (!pharmacy) {
    notFound();
  }

  const { data: kioskAssetRow } = await createClient()
    .from('kiosk_assets')
    .select('asset_code, equipment_serial')
    .eq('current_pharmacy_id', pharmacyId)
    .eq('status', 'assigned')
    .maybeSingle();
  const kioskAsset = kioskAssetRow
    ? {
        assetCode: String(kioskAssetRow.asset_code),
        serial: (kioskAssetRow.equipment_serial as string | null) ?? null,
      }
    : null;

  let orders: PharmacyOrderSummary[] = [];
  let ordersError: string | null = null;

  if (!ordersView.ok) {
    ordersError = ordersView.error;
  } else if (!ordersListed.ok) {
    ordersError = ordersListed.error;
  } else {
    orders = ordersListed.orders;
  }

  const pharmacyCustomers: SaCustomerRow[] = customersResult.ok
    ? customersResult.customers
    : [];
  const pharmacyCustomersError = customersResult.ok
    ? null
    : customersResult.error;

  const actorProfileId = profileResult.profile?.id ?? '';
  const usersCapabilities = buildPharmacyUsersCapabilities({
    actor: { kind: 'platform', profileId: actorProfileId },
    roles,
  });
  const saTotal = actorProfileId
    ? await hasPlatformSuperAdminRole(actorProfileId)
    : { ok: false };

  const isStagingEnv = isStagingQrEnvironment({
    appEnv: process.env.FF_APP_ENV,
    host: headers().get('x-forwarded-host') ?? headers().get('host'),
  });

  const [
    billingRes,
    billingAuditRes,
    draftsRes,
    billingWrite,
    issuerRow,
    pharmacyQuotesRes,
  ] =
    await Promise.all([
      getPharmacyBillingProfile(pharmacyId),
      listPharmacyBillingAudit(pharmacyId),
      listInvoiceDraftsForPharmacy(pharmacyId),
      canWritePharmacyBilling(),
      loadCurrentIssuerProfile(createClient()),
      listCommercialQuotesForPharmacy(pharmacyId),
    ]);

  const billingProfile = billingRes.ok
    ? billingRes.profile
    : mapBillingRow(null, { pharmacyId, revealBank: false });
  const billingCanRevealBank = billingRes.ok
    ? billingRes.canRevealBank
    : false;
  const billingAudit = billingAuditRes.ok ? billingAuditRes.entries : [];
  const invoiceDrafts = draftsRes.ok ? draftsRes.drafts : [];
  const pharmacyQuotes = pharmacyQuotesRes.ok ? pharmacyQuotesRes.quotes : [];
  const pharmacyQuotesAvailable = pharmacyQuotesRes.ok;
  const issuerLegalComplete = issuerRow
    ? issuerLegalCompleteness(issuerRow).complete
    : false;

  return (
    <PharmacyDetailClient
      initialTab={initialTab}
      isStagingEnv={isStagingEnv}
      pharmacy={pharmacy}
      plans={plans}
      launchSeats={launchSeats}
      launchSeatDetail={launchSeatDetail}
      launchSeatEvents={launchSeatEvents}
      canManageLaunchSeats={saTotal.ok}
      canGenerateMaterials={canGeneratePharmacyMaterials(saTotal.ok)}
      members={members}
      roles={roles}
      usersCapabilities={usersCapabilities}
      catalogProducts={catalog.ok ? catalog.products : []}
      catalogCategories={catalog.ok ? catalog.categories : []}
      catalogTotal={catalog.ok ? catalog.total : 0}
      catalogPage={catalog.ok ? catalog.page : 1}
      catalogPageSize={catalog.ok ? catalog.pageSize : 50}
      catalogLoadError={catalog.ok ? null : catalog.error}
      catalogMode={catalogMode}
      hasMasterProjection={hasMasterProjection}
      kioskDevices={kiosk.ok ? kiosk.devices : []}
      kioskDevicesError={kiosk.ok ? null : kiosk.error}
      kioskCommercialUiState={kioskEnt.uiState}
      kioskEntitlement={kioskEnt.entitlement}
      kioskModuleUsable={kioskEnt.moduleUsable}
      kioskAsset={kioskAsset}
      assistantCommercialUiState={assistantEnt.uiState}
      assistantEntitlement={assistantEnt.entitlement}
      assistantConsultChannelEligible={
        assistantEnt.uiState === 'contracted_active' ||
        assistantEnt.personalizedTrialActive
      }
      assistantUsageRequestCount={assistantUsage?.requestCount ?? 0}
      assistantUsagePeriodYm={assistantUsage?.periodYm ?? ''}
      assistantVoiceDictationEnabled={isAssistantVoiceDictationEnabled()}
      assistantCustomerPortalFlagEnabled={isCustomerAssistantWebEnabled()}
      assistantOpenAiConfigured={getAssistantOpenAiConfig().ok}
      homeEntrypoint={homeQr.ok ? homeQr.entrypoint : null}
      homeEntrypointError={homeQr.ok ? null : homeQr.error}
      orders={orders}
      ordersError={ordersError}
      pharmacyCustomers={pharmacyCustomers}
      pharmacyCustomersError={pharmacyCustomersError}
      billingProfile={billingProfile}
      billingCanRevealBank={billingCanRevealBank}
      billingCanWrite={billingWrite}
      billingAudit={billingAudit}
      invoiceDrafts={invoiceDrafts}
      issuerLegalComplete={issuerLegalComplete}
      pharmacyQuotes={pharmacyQuotes}
      pharmacyQuotesAvailable={pharmacyQuotesAvailable}
    />
  );
}
