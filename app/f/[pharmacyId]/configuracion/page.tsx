import { PharmacyTenantSettings } from '@/components/pharmacy-tenant/pharmacy-tenant-settings';
import { createClient } from '@/lib/supabase/server';
import { loadPharmacyTenantContext } from '@/lib/pharmacies/tenant';
import { loadTenantSubscriptionSummary } from '@/lib/pharmacies/tenant-subscription';
import { canViewTenantSubscriptionSummary } from '@/lib/pharmacies/tenant-subscription-summary';

export const dynamic = 'force-dynamic';

export default async function PharmacyConfiguracionPage({
  params,
}: {
  params: { pharmacyId: string };
}) {
  const result = await loadPharmacyTenantContext(params.pharmacyId);
  if (!result.ok) {
    return null;
  }

  const canViewSubscription = canViewTenantSubscriptionSummary(
    result.context.membership.roleKey
  );
  const subscriptionSummary = canViewSubscription
    ? await loadTenantSubscriptionSummary(params.pharmacyId)
    : null;

  const role = result.context.membership.roleKey;
  const canEditContact =
    role === 'PHARMACY_OWNER' || role === 'PHARMACY_ADMIN';

  const supabase = createClient();
  const { data: settings } = await supabase
    .from('pharmacy_settings')
    .select('schedule, phone, whatsapp, email')
    .eq('pharmacy_id', params.pharmacyId)
    .maybeSingle();

  return (
    <PharmacyTenantSettings
      context={result.context}
      subscriptionSummary={subscriptionSummary}
      publicContact={{
        canEdit: canEditContact,
        schedule: settings?.schedule ?? '',
        phone: settings?.phone ?? '',
        whatsapp: settings?.whatsapp ?? '',
        email: settings?.email ?? '',
      }}
    />
  );
}
