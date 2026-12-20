import { Bot } from 'lucide-react';

import { PharmacyAssistantSettingsPanel } from '@/components/kiosk/pharmacy-assistant-settings-panel';
import { PharmacyTenantModulePage } from '@/components/pharmacy-tenant/pharmacy-tenant-module-page';
import { createClient } from '@/lib/supabase/server';
import { getCurrentProfile } from '@/lib/auth/platform';
import { listAutoFaqsWithAnswers } from '@/lib/assistant/auto-faqs';
import { ensurePharmacyAssistantDefaults } from '@/lib/assistant/default-settings';
import { loadPharmacyPublicContext } from '@/lib/assistant/load-pharmacy-public-context';
import { getPharmacyAssistantEntitlement } from '@/lib/kiosk/assistant/entitlement';
import { resolvePharmacistConsultEnabled } from '@/lib/kiosk/assistant/pharmacist-consult';
import {
  getPharmacyAssistantSettings,
  getPharmacyAssistantUsageCurrentMonth,
} from '@/lib/kiosk/assistant/settings';

export const dynamic = 'force-dynamic';

export default async function PharmacyAsistentePage({
  params,
}: {
  params: { pharmacyId: string };
}) {
  const pharmacyId = params.pharmacyId;
  const { profile } = await getCurrentProfile();

  await ensurePharmacyAssistantDefaults(pharmacyId, {
    updatedBy: profile?.id ?? null,
  });

  const [ent, settings, usage, canEdit, publicContext] = await Promise.all([
    getPharmacyAssistantEntitlement(pharmacyId),
    getPharmacyAssistantSettings(pharmacyId),
    getPharmacyAssistantUsageCurrentMonth(pharmacyId),
    canEditAssistantSettings(pharmacyId),
    loadPharmacyPublicContext(pharmacyId),
  ]);

  const resolvedSettings = settings ?? {
    pharmacyId,
    assistantName: 'Asistente FarmaFácil',
    welcomeMessage: '',
    customInstructions: '',
    faqs: [],
    servicesInfo: '',
    hoursInfo: '',
    pharmacistConsultEnabled: false,
  };

  const pharmacistConsultEnabled = resolvePharmacistConsultEnabled({
    mode: ent.personalizedTrialActive
      ? 'trial_personalized'
      : (ent.entitlement?.mode ?? 'off'),
    entitlementFlag:
      ent.entitlement?.pharmacistConsultEnabled === true ||
      resolvedSettings.pharmacistConsultEnabled === true,
  });

  const ctxForFaqs =
    publicContext &&
    ({
      ...publicContext,
      pharmacistConsultEnabled,
      fields: {
        ...publicContext.fields,
        pharmacistConsult: pharmacistConsultEnabled ? 'available' : 'missing',
      },
    } as typeof publicContext);

  const autoFaqs = ctxForFaqs
    ? listAutoFaqsWithAnswers(ctxForFaqs, 'customer_portal')
    : [];

  const channels = {
    kiosk: ent.moduleUsable,
    customerPortal: ent.moduleUsable,
  };

  return (
    <PharmacyTenantModulePage
      title="Asistente virtual"
      description="Personaliza la atención digital de tus clientes"
      icon={Bot}
      moduleTitle="Asistente virtual"
      moduleDescription="Configura nombre, bienvenida y FAQs. El asistente usa los datos públicos de tu farmacia en el kiosko y en el área cliente."
    >
      <PharmacyAssistantSettingsPanel
        pharmacyId={pharmacyId}
        uiState={ent.uiState}
        moduleUsable={ent.moduleUsable}
        settings={{
          ...resolvedSettings,
          pharmacistConsultEnabled,
        }}
        requestCount={usage?.requestCount ?? 0}
        monthlyLimit={ent.entitlement?.monthlyRequestLimit ?? null}
        canEdit={canEdit}
        publicContext={ctxForFaqs ?? publicContext}
        autoFaqs={autoFaqs}
        channels={channels}
      />
    </PharmacyTenantModulePage>
  );
}

async function canEditAssistantSettings(pharmacyId: string): Promise<boolean> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_has_pharmacy_permission', {
    p_pharmacy_id: pharmacyId,
    p_permission_key: 'settings.update',
  });
  if (error) {
    console.error('[assistant] settings permission', error.message);
    return false;
  }
  return data === true;
}
