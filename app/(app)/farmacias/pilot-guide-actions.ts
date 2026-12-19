'use server';

import { revalidatePath } from 'next/cache';

import { prepareExistingPharmacyCommercialPrepAction, setCommercialTrialPlanAction } from '@/app/(app)/tarifas/actions';
import { getCurrentProfile, hasPlatformPermission } from '@/lib/auth/platform';
import type { PilotScope } from '@/lib/commercial/pilot-economics';
import { pilotConfigIsEditable } from '@/lib/commercial/pilot-guide';
import type { PilotTrialPlanSku } from '@/lib/commercial/pilots-queries';
import { createClient } from '@/lib/supabase/server';

const SCOPE_KEY = 'pilot_scope';

function isPlan(value: string): value is PilotTrialPlanSku {
  return (
    value === 'general' ||
    value === 'personalized' ||
    value === 'ai_personalized'
  );
}

function isScope(value: string): value is PilotScope {
  return value === 'app' || value === 'app_kiosk';
}

/**
 * Guarda plan y modalidad de un piloto preparado.
 * Si ya hay uno abierto, no crea otro ni llama a la activación.
 */
export async function savePilotGuideConfigAction(input: {
  pharmacyId: string;
  planSku: string;
  scope: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const allowed = await hasPlatformPermission('platform.commercial_trials.manage');
  if (!allowed.ok) {
    return { ok: false, error: 'No tienes permiso para gestionar pilotos.' };
  }
  const pharmacyId = input.pharmacyId?.trim() ?? '';
  if (!pharmacyId || !isPlan(input.planSku) || !isScope(input.scope)) {
    return { ok: false, error: 'Elige un plan y una modalidad.' };
  }

  const supabase = createClient();
  const { data: openRows, error: openError } = await supabase
    .from('pharmacy_commercial_trials')
    .select('id, status, trial_plan_sku')
    .eq('pharmacy_id', pharmacyId)
    .in('status', ['draft', 'ready', 'active', 'extended'])
    .order('created_at', { ascending: false })
    .limit(1);
  if (openError) {
    return { ok: false, error: 'No se ha podido leer el piloto.' };
  }
  const open = openRows?.[0] as
    | { id: string; status: string; trial_plan_sku: string | null }
    | undefined;

  if (open && !pilotConfigIsEditable(open.status)) {
    return {
      ok: false,
      error: 'Los 15 días ya han empezado. Esta configuración no se modifica.',
    };
  }

  if (!open) {
    const prepared = await prepareExistingPharmacyCommercialPrepAction({
      pharmacyId,
      trialPlanSku: input.planSku,
    });
    if (!prepared.ok) return prepared;
  } else if (open.trial_plan_sku !== input.planSku) {
    const changed = await setCommercialTrialPlanAction(pharmacyId, input.planSku);
    if (!changed.ok) return changed;
  }

  const { data: settings, error: settingsError } = await supabase
    .from('pharmacy_settings')
    .select('extra')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  if (settingsError || !settings) {
    return { ok: false, error: 'No se ha podido guardar la modalidad.' };
  }
  const extra =
    settings.extra &&
    typeof settings.extra === 'object' &&
    !Array.isArray(settings.extra)
      ? { ...(settings.extra as Record<string, unknown>) }
      : {};
  extra[SCOPE_KEY] = input.scope;
  const { profile } = await getCurrentProfile();
  const { error: updateError } = await supabase
    .from('pharmacy_settings')
    .update({ extra, updated_by: profile?.id ?? null })
    .eq('pharmacy_id', pharmacyId);
  if (updateError) {
    return { ok: false, error: 'No se ha podido guardar la modalidad.' };
  }

  revalidatePath('/farmacias');
  revalidatePath(`/farmacias/${pharmacyId}`);
  revalidatePath(`/farmacias/${pharmacyId}/piloto`);
  revalidatePath('/tarifas');
  return { ok: true };
}
