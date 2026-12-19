import { createClient } from '@/lib/supabase/server';
import {
  buildPharmacyPublicContext,
  type PharmacyPublicContext,
} from '@/lib/assistant/pharmacy-public-context';

/**
 * Carga contexto público vía RPC DEFINER (mig. 120) o fallback select con sesión.
 */
export async function loadPharmacyPublicContext(
  pharmacyId: string
): Promise<PharmacyPublicContext | null> {
  if (!pharmacyId || !/^[0-9a-f-]{36}$/i.test(pharmacyId)) return null;
  const supabase = createClient();

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'ff_assistant_pharmacy_public_context_v1',
    { p_pharmacy_id: pharmacyId }
  );

  if (!rpcError && rpcData && typeof rpcData === 'object') {
    const row = rpcData as Record<string, unknown>;
    if (String(row.status ?? '') === 'ok') {
      return buildPharmacyPublicContext({
        pharmacyId,
        name: row.name as string | null,
        visibleName: row.visible_name as string | null,
        addressLine: row.address_line as string | null,
        postalCode: row.postal_code as string | null,
        city: row.city as string | null,
        province: row.province as string | null,
        country: row.country as string | null,
        web: row.web as string | null,
        phone: row.phone as string | null,
        whatsapp: row.whatsapp as string | null,
        email: row.email as string | null,
        schedule: row.schedule as string | null,
        timezone: row.timezone as string | null,
        servicesInfo: row.services_info as string | null,
        catalogMode: row.catalog_mode as string | null,
        pharmacistConsultEnabled: row.pharmacist_consult_enabled === true,
      });
    }
  }

  const { data: pharmacy } = await supabase
    .from('pharmacies')
    .select('id, name, address_line, postal_code, city, province, country, web')
    .eq('id', pharmacyId)
    .maybeSingle();
  const { data: settings } = await supabase
    .from('pharmacy_settings')
    .select(
      'visible_name, phone, whatsapp, email, schedule, timezone, catalog_mode'
    )
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  const { data: asst } = await supabase
    .from('pharmacy_assistant_settings')
    .select('services_info, pharmacist_consult_enabled')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();

  if (!pharmacy && !settings) return null;

  return buildPharmacyPublicContext({
    pharmacyId,
    name: pharmacy?.name ?? null,
    visibleName: settings?.visible_name ?? null,
    addressLine: pharmacy?.address_line ?? null,
    postalCode: pharmacy?.postal_code ?? null,
    city: pharmacy?.city ?? null,
    province: pharmacy?.province ?? null,
    country: pharmacy?.country ?? null,
    web: pharmacy?.web ?? null,
    phone: settings?.phone ?? null,
    whatsapp: settings?.whatsapp ?? null,
    email: settings?.email ?? null,
    schedule: settings?.schedule ?? null,
    timezone: settings?.timezone ?? null,
    servicesInfo: asst?.services_info ?? null,
    catalogMode: settings?.catalog_mode ?? null,
    pharmacistConsultEnabled: asst?.pharmacist_consult_enabled === true,
  });
}
