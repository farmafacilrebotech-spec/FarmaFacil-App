/**
 * Configuración inicial del asistente (idempotente, sin activar módulo ni consumir IA).
 */

import { createClient } from '@/lib/supabase/server';
import { resolvePharmacyDisplayName } from '@/lib/pharmacies/display-name';
import {
  buildDefaultAssistantName,
  buildDefaultAssistantWelcome,
} from '@/lib/assistant/default-settings-text';

export {
  buildDefaultAssistantName,
  buildDefaultAssistantWelcome,
} from '@/lib/assistant/default-settings-text';

export type EnsureAssistantDefaultsResult =
  | { ok: true; created: boolean; updatedDefaults: boolean; displayName: string }
  | { ok: false; error: string };

/**
 * Garantiza fila de settings con nombre/bienvenida por defecto.
 * No sobrescribe personalizaciones no vacías / no genéricas legacy.
 * No activa entitlement ni genera consumo.
 */
export async function ensurePharmacyAssistantDefaults(
  pharmacyId: string,
  opts?: { updatedBy?: string | null }
): Promise<EnsureAssistantDefaultsResult> {
  if (!pharmacyId || !/^[0-9a-f-]{36}$/i.test(pharmacyId)) {
    return { ok: false, error: 'Farmacia no válida.' };
  }

  const supabase = createClient();

  // Preferir RPC 120 si existe.
  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'ff_ensure_pharmacy_assistant_defaults_v1',
    {
      p_pharmacy_id: pharmacyId,
      p_updated_by: opts?.updatedBy ?? null,
    }
  );
  if (!rpcError && rpcData && typeof rpcData === 'object') {
    const row = rpcData as Record<string, unknown>;
    if (String(row.status ?? '') === 'ok') {
      return {
        ok: true,
        created: row.created === true,
        updatedDefaults: row.updated_defaults === true,
        displayName: String(row.display_name ?? 'Tu farmacia'),
      };
    }
  }

  const { data: pharmacy } = await supabase
    .from('pharmacies')
    .select('name')
    .eq('id', pharmacyId)
    .maybeSingle();
  const { data: settings } = await supabase
    .from('pharmacy_settings')
    .select('visible_name')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();

  const displayName = resolvePharmacyDisplayName({
    visibleName: settings?.visible_name,
    name: pharmacy?.name,
    fallback: 'Tu farmacia',
  });
  const defaultName = buildDefaultAssistantName(displayName);
  const defaultWelcome = buildDefaultAssistantWelcome(displayName);

  const { data: existing } = await supabase
    .from('pharmacy_assistant_settings')
    .select('assistant_name, welcome_message')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();

  if (!existing) {
    const { error } = await supabase.from('pharmacy_assistant_settings').insert({
      pharmacy_id: pharmacyId,
      assistant_name: defaultName,
      welcome_message: defaultWelcome,
      custom_instructions: '',
      faqs: [],
      services_info: '',
      hours_info: '',
      pharmacist_consult_enabled: false,
      updated_by: opts?.updatedBy ?? null,
    });
    if (error) {
      console.error('[assistant] ensure defaults insert', error.message);
      return { ok: false, error: error.message };
    }
    return {
      ok: true,
      created: true,
      updatedDefaults: true,
      displayName,
    };
  }

  const currentName = String(existing.assistant_name ?? '').trim();
  const currentWelcome = String(existing.welcome_message ?? '').trim();
  const legacyNames = new Set([
    '',
    'Asistente FarmaFácil',
    'Asistente FarmaFacil',
  ]);
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  let updatedDefaults = false;
  if (legacyNames.has(currentName)) {
    patch.assistant_name = defaultName;
    updatedDefaults = true;
  }
  if (!currentWelcome) {
    patch.welcome_message = defaultWelcome;
    updatedDefaults = true;
  }
  if (!updatedDefaults) {
    return { ok: true, created: false, updatedDefaults: false, displayName };
  }
  if (opts?.updatedBy) patch.updated_by = opts.updatedBy;

  const { error } = await supabase
    .from('pharmacy_assistant_settings')
    .update(patch)
    .eq('pharmacy_id', pharmacyId);
  if (error) {
    console.error('[assistant] ensure defaults update', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true, created: false, updatedDefaults: true, displayName };
}
