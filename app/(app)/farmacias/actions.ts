'use server';

import { revalidatePath } from 'next/cache';
import { mergeTitularExtra } from '@/lib/pharmacies/titular-access';
import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';
import { mapCommercialRpcError } from '@/lib/commercial/rpc-errors';
import { resolveCreatePharmacyRoute } from '@/lib/commercial/pharmacy-onboarding';
import { getPharmacyHomeEntrypoint } from '@/lib/pharmacies/pharmacy-home-entrypoint';
import type {
  CreatePharmacyInput,
  UpdatePharmacyBrandingInput,
  UpdatePharmacyGeneralInput,
  UpdatePharmacySettingsInput,
} from '@/lib/pharmacies/types';

/** Datos identificativos / branding visibles: solo SuperAdmin. */
async function requireSuperAdminPharmacyWrite(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const write = await hasPlatformPermission('platform.pharmacies.write');
  if (!write.ok) {
    return {
      ok: false,
      error:
        'Solo SuperAdmin puede modificar datos identificativos de la farmacia. El titular debe solicitarlo por escrito a FarmaFácil.',
    };
  }
  return { ok: true };
}

export type CreatePharmacyResult =
  | {
      ok: true;
      pharmacyId: string;
      /** prep comercial: trial ready, sin reloj */
      trialId?: string;
      trialStatus?: string;
      catalogMode?: string;
      publicUrl?: string | null;
      clockStarted?: false;
    }
  | { ok: false; error: string };

export type UpdatePharmacyResult =
  | { ok: true }
  | { ok: false; error: string };

function emptyToNull(value: string | null | undefined): string | null {
  const v = value?.trim() ?? '';
  return v.length > 0 ? v : null;
}

function mapUpdateError(message: string, code?: string): string {
  const m = message.toLowerCase();
  if (code === '42501' || m.includes('permission') || m.includes('42501')) {
    return 'No tienes permiso para editar farmacias.';
  }
  if (m.includes('check') && m.includes('color')) {
    return 'Los colores deben tener formato #RRGGBB.';
  }
  if (m.includes('pharmacies_name_not_blank') || m.includes('name')) {
    return 'El nombre de la farmacia es obligatorio.';
  }
  return 'No se han podido guardar los cambios. Inténtalo de nuevo.';
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function saveTitularAccess(
  pharmacyId: string,
  userId: string,
  titular: { fullName?: string | null; accessEmail?: string | null }
): Promise<void> {
  const supabase = createClient();
  const { data: row } = await supabase
    .from('pharmacy_settings')
    .select('extra')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  const extra = mergeTitularExtra(row?.extra, titular);
  const { error } = await supabase
    .from('pharmacy_settings')
    .update({ extra, updated_by: userId })
    .eq('pharmacy_id', pharmacyId);
  if (error) {
    console.error('[pharmacies] titular access', error.code, error.message);
  }
}

function isValidCif(value: string): boolean {
  // Validación ligera ES: letra + 7–8 dígitos + control opcional, o NIF numérico.
  const v = value.trim().toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z]\d{7,8}[A-Z0-9]?$/.test(v) || /^\d{8}[A-Z]$/.test(v);
}

function isHexColor(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value);
}

/**
 * Alta SuperAdmin unificada.
 * - Registrada → ff_create_pharmacy_registered_v1 (sin piloto/plan/entitlements).
 * - Piloto → ff_create_pharmacy_commercial_prep_v1 (sin trial 30d, sin reloj).
 * - General / Personalizado / IA → asignación vía ff_assign_commercial_plan_v1.
 */
export async function createPharmacyAction(
  input: CreatePharmacyInput
): Promise<CreatePharmacyResult> {
  const name = input.name?.trim() ?? '';
  if (!name) {
    return { ok: false, error: 'El nombre de la farmacia es obligatorio.' };
  }

  const commercialPlan = input.commercial_plan;
  if (!commercialPlan) {
    return {
      ok: false,
      error:
        'Selecciona una modalidad (Registrada o Piloto). Los planes comerciales se asignan después.',
    };
  }

  const route = resolveCreatePharmacyRoute(commercialPlan);
  if (!route.ok) {
    return { ok: false, error: route.error };
  }

  const email = input.email?.trim() ?? '';
  if (email && !isValidEmail(email)) {
    return { ok: false, error: 'El email de contacto público no es válido.' };
  }
  const titularAccessEmail = input.titular_access_email?.trim() ?? '';
  if (titularAccessEmail && !isValidEmail(titularAccessEmail)) {
    return { ok: false, error: 'El email de acceso del titular no es válido.' };
  }

  const cif = input.cif?.trim() ?? '';
  if (cif && !isValidCif(cif)) {
    return { ok: false, error: 'El CIF/NIF no tiene un formato válido.' };
  }

  const primary = input.primary_color?.trim() || null;
  const secondary = input.secondary_color?.trim() || null;
  if (primary && !isHexColor(primary)) {
    return { ok: false, error: 'El color primario debe ser #RRGGBB.' };
  }
  if (secondary && !isHexColor(secondary)) {
    return { ok: false, error: 'El color secundario debe ser #RRGGBB.' };
  }

  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión para crear una farmacia.' };
  }

  const rpcArgs = {
    p_name: name,
    p_legal_name: input.legal_name?.trim() || null,
    p_cif: cif || null,
    p_email: email || null,
    p_phone: input.phone?.trim() || null,
    p_web: input.web?.trim() || null,
    p_address_line: input.address_line?.trim() || null,
    p_postal_code: input.postal_code?.trim() || null,
    p_city: input.city?.trim() || null,
    p_province: input.province?.trim() || null,
    p_country: input.country?.trim() || 'ES',
    p_logo_color: input.logo_color?.trim() || primary,
    p_primary_color: primary,
    p_secondary_color: secondary,
    p_welcome_message: input.welcome_message?.trim() || null,
    p_visible_name: input.visible_name?.trim() || null,
    p_schedule: input.schedule?.trim() || null,
    p_settings_phone: input.settings_phone?.trim() || input.phone?.trim() || null,
    p_whatsapp: input.whatsapp?.trim() || null,
    p_settings_email: input.settings_email?.trim() || email || null,
  };

  const { data, error } = await supabase.rpc(route.rpc, rpcArgs);

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[pharmacies] create', {
        rpc: route.rpc,
        message: error.message,
        code: error.code,
        details: error.details,
      });
    }
    return {
      ok: false,
      error: mapCommercialRpcError(error.message, error.code),
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (!payload || payload.status !== 'ok') {
    return {
      ok: false,
      error:
        commercialPlan === 'registrada'
          ? 'No se ha podido registrar la farmacia. Inténtalo de nuevo.'
          : 'No se ha podido preparar la farmacia comercial. Inténtalo de nuevo.',
    };
  }

  const createdPharmacyId = String(payload.pharmacy_id ?? '');
  const titularName = input.titular_full_name?.trim() || null;
  if (createdPharmacyId && (titularName || titularAccessEmail)) {
    await saveTitularAccess(createdPharmacyId, user.id, {
      fullName: titularName,
      accessEmail: titularAccessEmail || null,
    });
  }
  const titularColegiado = input.titular_colegiado?.trim() || null;
  const officialCode = input.official_pharmacy_code?.trim() || null;
  if (createdPharmacyId && (titularColegiado || officialCode)) {
    const { error: idErr } = await supabase
      .from('pharmacies')
      .update({
        titular_colegiado: titularColegiado,
        official_pharmacy_code: officialCode,
        updated_by: user.id,
      })
      .eq('id', createdPharmacyId);
    if (!idErr) {
      await supabase.rpc('ff_write_audit_log', {
        p_action: 'pharmacy.identity_codes_set_on_create',
        p_pharmacy_id: createdPharmacyId,
        p_entity_type: 'pharmacy',
        p_entity_id: createdPharmacyId,
        p_metadata: {
          titular_colegiado: titularColegiado,
          official_pharmacy_code: officialCode,
        },
      });
    }
  }

  const pharmacyId = String(payload.pharmacy_id ?? '');
  const trialId = String(payload.trial_id ?? '');
  if (!pharmacyId) {
    return { ok: false, error: 'No se ha podido crear la farmacia. Inténtalo de nuevo.' };
  }

  let publicUrl: string | null = null;
  const ep = await getPharmacyHomeEntrypoint(pharmacyId);
  if (ep.ok && ep.entrypoint) {
    publicUrl = ep.entrypoint.publicUrl;
  }

  revalidatePath('/farmacias');
  revalidatePath(`/farmacias/${pharmacyId}`);
  revalidatePath('/tarifas');

  const isRegistered = commercialPlan === 'registrada';
  return {
    ok: true,
    pharmacyId,
    trialId: trialId || undefined,
    trialStatus: isRegistered
      ? undefined
      : String(payload.trial_status ?? 'ready'),
    catalogMode: isRegistered
      ? undefined
      : String(payload.catalog_mode ?? 'generic'),
    publicUrl,
    clockStarted: false,
  };
}

export async function updatePharmacyGeneralAction(
  pharmacyId: string,
  input: UpdatePharmacyGeneralInput
): Promise<UpdatePharmacyResult> {
  if (!pharmacyId) {
    return { ok: false, error: 'Farmacia no válida.' };
  }

  const gate = await requireSuperAdminPharmacyWrite();
  if (!gate.ok) return gate;

  const name = input.name?.trim() ?? '';
  if (!name) {
    return { ok: false, error: 'El nombre de la farmacia es obligatorio.' };
  }

  const email = emptyToNull(input.email);
  if (email && !isValidEmail(email)) {
    return { ok: false, error: 'El email de contacto público no es válido.' };
  }
  const titularAccessEmail = emptyToNull(input.titular_access_email);
  if (titularAccessEmail && !isValidEmail(titularAccessEmail)) {
    return { ok: false, error: 'El email de acceso del titular no es válido.' };
  }

  const cif = emptyToNull(input.cif);
  if (cif && !isValidCif(cif)) {
    return { ok: false, error: 'El CIF/NIF no tiene un formato válido.' };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión para editar la farmacia.' };
  }

  const { data: before } = await supabase
    .from('pharmacies')
    .select(
      'name, legal_name, cif, titular_colegiado, official_pharmacy_code, email, phone, web, address_line, postal_code, city, province, country'
    )
    .eq('id', pharmacyId)
    .maybeSingle();

  const titularColegiado = emptyToNull(input.titular_colegiado);
  const officialPharmacyCode = emptyToNull(input.official_pharmacy_code);

  const { data, error } = await supabase
    .from('pharmacies')
    .update({
      name,
      legal_name: emptyToNull(input.legal_name),
      cif,
      titular_colegiado: titularColegiado,
      official_pharmacy_code: officialPharmacyCode,
      email,
      phone: emptyToNull(input.phone),
      web: emptyToNull(input.web),
      address_line: emptyToNull(input.address_line),
      postal_code: emptyToNull(input.postal_code),
      city: emptyToNull(input.city),
      province: emptyToNull(input.province),
      country: emptyToNull(input.country) || 'ES',
      updated_by: user.id,
    })
    .eq('id', pharmacyId)
    .select('id')
    .maybeSingle();

  if (
    !error &&
    (input.titular_full_name !== undefined ||
      input.titular_access_email !== undefined)
  ) {
    await saveTitularAccess(pharmacyId, user.id, {
      fullName:
        input.titular_full_name === undefined
          ? undefined
          : emptyToNull(input.titular_full_name),
      accessEmail:
        input.titular_access_email === undefined
          ? undefined
          : titularAccessEmail,
    });
  }

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[pharmacies] update general', {
        message: error.message,
        code: error.code,
      });
    }
    return { ok: false, error: mapUpdateError(error.message, error.code) };
  }

  if (!data) {
    return {
      ok: false,
      error: 'No se ha podido actualizar la farmacia. Comprueba tus permisos.',
    };
  }

  await supabase.rpc('ff_write_audit_log', {
    p_action: 'pharmacy.identity_updated',
    p_pharmacy_id: pharmacyId,
    p_entity_type: 'pharmacy',
    p_entity_id: pharmacyId,
    p_metadata: {
      before: before ?? null,
      after: {
        name,
        legal_name: emptyToNull(input.legal_name),
        cif,
        titular_colegiado: titularColegiado,
        official_pharmacy_code: officialPharmacyCode,
        email,
        phone: emptyToNull(input.phone),
        web: emptyToNull(input.web),
        address_line: emptyToNull(input.address_line),
        postal_code: emptyToNull(input.postal_code),
        city: emptyToNull(input.city),
        province: emptyToNull(input.province),
        country: emptyToNull(input.country) || 'ES',
      },
    },
  });

  revalidatePath('/farmacias');
  revalidatePath(`/farmacias/${pharmacyId}`);
  return { ok: true };
}

export async function updatePharmacyPersonalizationAction(
  pharmacyId: string,
  branding: UpdatePharmacyBrandingInput,
  settings: UpdatePharmacySettingsInput
): Promise<UpdatePharmacyResult> {
  if (!pharmacyId) {
    return { ok: false, error: 'Farmacia no válida.' };
  }

  const gate = await requireSuperAdminPharmacyWrite();
  if (!gate.ok) return gate;

  const primary = emptyToNull(branding.primary_color);
  const secondary = emptyToNull(branding.secondary_color);
  if (primary && !isHexColor(primary)) {
    return { ok: false, error: 'El color primario debe ser #RRGGBB.' };
  }
  if (secondary && !isHexColor(secondary)) {
    return { ok: false, error: 'El color secundario debe ser #RRGGBB.' };
  }

  const settingsEmail = emptyToNull(settings.email);
  if (settingsEmail && !isValidEmail(settingsEmail)) {
    return { ok: false, error: 'El email de ajustes no es válido.' };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión para editar la farmacia.' };
  }

  const { data: brandingRow, error: brandingError } = await supabase
    .from('pharmacy_branding')
    .update({
      primary_color: primary,
      secondary_color: secondary,
      welcome_message: emptyToNull(branding.welcome_message),
      updated_by: user.id,
    })
    .eq('pharmacy_id', pharmacyId)
    .select('pharmacy_id')
    .maybeSingle();

  if (brandingError) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[pharmacies] update branding', {
        message: brandingError.message,
        code: brandingError.code,
      });
    }
    return {
      ok: false,
      error: mapUpdateError(brandingError.message, brandingError.code),
    };
  }

  if (!brandingRow) {
    return {
      ok: false,
      error:
        'No se ha podido actualizar el branding. Comprueba tus permisos o que exista el registro.',
    };
  }

  const { data: settingsRow, error: settingsError } = await supabase
    .from('pharmacy_settings')
    .update({
      visible_name: emptyToNull(settings.visible_name),
      schedule: emptyToNull(settings.schedule),
      phone: emptyToNull(settings.phone),
      whatsapp: emptyToNull(settings.whatsapp),
      email: settingsEmail,
      updated_by: user.id,
    })
    .eq('pharmacy_id', pharmacyId)
    .select('pharmacy_id')
    .maybeSingle();

  if (settingsError) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[pharmacies] update settings', {
        message: settingsError.message,
        code: settingsError.code,
      });
    }
    return {
      ok: false,
      error: mapUpdateError(settingsError.message, settingsError.code),
    };
  }

  if (!settingsRow) {
    return {
      ok: false,
      error:
        'No se han podido actualizar los ajustes. Comprueba tus permisos o que exista el registro.',
    };
  }

  revalidatePath('/farmacias');
  revalidatePath(`/farmacias/${pharmacyId}`);
  return { ok: true };
}

function mapChangePlanError(message: string, code?: string): string {
  const m = message.toLowerCase();
  if (code === '42501' || m.includes('permission') || m.includes('42501')) {
    return 'No tienes permiso para cambiar el plan de la farmacia.';
  }
  if (m.includes('not_authenticated')) {
    return 'Debes iniciar sesión para cambiar el plan.';
  }
  if (m.includes('plan_already_current')) {
    return 'La farmacia ya tiene este plan.';
  }
  if (m.includes('subscription_status_not_changeable')) {
    return 'No se puede cambiar el plan con el estado actual de la suscripción.';
  }
  if (m.includes('current_subscription_not_found')) {
    return 'No se ha encontrado una suscripción activa o en periodo de prueba.';
  }
  if (m.includes('plan_not_found_or_inactive')) {
    return 'El plan seleccionado no está disponible.';
  }
  if (m.includes('plan_has_no_active_modules')) {
    return 'El plan seleccionado no tiene módulos disponibles.';
  }
  if (m.includes('pharmacy_not_found')) {
    return 'No se ha encontrado la farmacia.';
  }
  return 'No se ha podido cambiar el plan. Inténtalo de nuevo.';
}

/** UI / plans.key comercial → SKU commercial_plan_skus.key */
function commercialPlansKeyToSku(planKey: string): string | null {
  const k = planKey.trim().toLowerCase();
  if (k === 'general') return 'general';
  if (k === 'personalizado' || k === 'personalized') return 'personalized';
  if (
    k === 'asistente_ia_personalizado' ||
    k === 'ai_personalized' ||
    k === 'ia'
  ) {
    return 'ai_personalized';
  }
  if (k === 'piloto' || k === 'pilot') return 'pilot';
  return null;
}

export async function changePharmacyPlanAction(
  pharmacyId: string,
  newPlanKey: string,
  options?: {
    useLaunchPromo?: boolean;
    endOpenPilot?: boolean;
    /** Contratación explícita (no cambio de plan en prueba). */
    confirmContract?: boolean;
    reason?: string;
  }
): Promise<UpdatePharmacyResult> {
  if (!pharmacyId) {
    return { ok: false, error: 'Farmacia no válida.' };
  }

  const planKey = newPlanKey?.trim() ?? '';
  if (!planKey) {
    return { ok: false, error: 'Selecciona un plan válido.' };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión para cambiar el plan.' };
  }

  const commercialSku = commercialPlansKeyToSku(planKey);

  // Planes comerciales: únicamente ff_assign_commercial_plan_v1 (nunca 017).
  if (commercialSku) {
    // 093: assign no reserva plaza. useLaunchPromo → error orientativo del RPC.
    if (options?.useLaunchPromo === true) {
      return {
        ok: false,
        error:
          'La plaza promocional se gestiona aparte (Reservar plaza). La asignación de plan ya no reserva ni libera plazas.',
      };
    }

    // Piloto abierto: cambiar plan EN PRUEBA (no contratar / no suscripción).
    if (commercialSku !== 'pilot' && options?.confirmContract !== true) {
      const { data: openTrials } = await supabase
        .from('pharmacy_commercial_trials')
        .select('id,status')
        .eq('pharmacy_id', pharmacyId)
        .in('status', ['ready', 'active', 'extended'])
        .limit(1);
      if (openTrials && openTrials.length > 0) {
        const trialSku =
          commercialSku === 'general' ||
          commercialSku === 'personalized' ||
          commercialSku === 'ai_personalized'
            ? commercialSku
            : null;
        if (!trialSku) {
          return {
            ok: false,
            error:
              'Con piloto abierto solo puedes cambiar a General, Personalizado o Asistente IA.',
          };
        }
        const { data, error } = await supabase.rpc(
          'ff_commercial_trial_set_plan_v1',
          {
            p_pharmacy_id: pharmacyId,
            p_trial_plan_sku: trialSku,
          }
        );
        if (error) {
          return {
            ok: false,
            error: mapAssignCommercialError(error.message, error.code),
          };
        }
        const payload = data as { status?: string } | null;
        if (payload?.status && payload.status !== 'ok') {
          return {
            ok: false,
            error: mapAssignCommercialError(String(payload.status)),
          };
        }
        revalidatePath('/farmacias');
        revalidatePath(`/farmacias/${pharmacyId}`);
        revalidatePath('/tarifas');
        return { ok: true };
      }
    }

    const { data, error } = await supabase.rpc('ff_assign_commercial_plan_v1', {
      p_pharmacy_id: pharmacyId,
      p_commercial_plan_key: commercialSku,
      p_reason: options?.reason?.trim() || 'sa_change_plan_dialog',
      p_end_open_pilot: options?.endOpenPilot === true,
      p_use_launch_promo: false,
      p_confirm_contract: options?.confirmContract === true,
    });
    if (error) {
      if (process.env.NODE_ENV === 'development') {
        console.error('[pharmacies] ff_assign_commercial_plan_v1', {
          message: error.message,
          code: error.code,
          details: error.details,
        });
      }
      return {
        ok: false,
        error: mapAssignCommercialError(error.message, error.code),
      };
    }
    const payload = data as { status?: string } | null;
    if (payload?.status && payload.status !== 'ok') {
      return {
        ok: false,
        error: mapAssignCommercialError(String(payload.status)),
      };
    }
    revalidatePath('/farmacias');
    revalidatePath(`/farmacias/${pharmacyId}`);
    revalidatePath('/tarifas');
    return { ok: true };
  }

  // Solo claves legacy kernel vía 017.
  const { data: planRow, error: planLookupError } = await supabase
    .from('plans')
    .select('id, key, is_active')
    .eq('key', planKey)
    .eq('is_active', true)
    .maybeSingle();
  if (planLookupError || !planRow) {
    return {
      ok: false,
      error:
        'Ese plan no está disponible en el catálogo técnico activo. No se ha modificado la suscripción.',
    };
  }

  const { error } = await supabase.rpc('ff_change_pharmacy_plan_v1', {
    p_pharmacy_id: pharmacyId,
    p_new_plan_key: planKey,
  });

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[pharmacies] ff_change_pharmacy_plan_v1', {
        message: error.message,
        code: error.code,
        details: error.details,
      });
    }
    return { ok: false, error: mapChangePlanError(error.message, error.code) };
  }

  revalidatePath('/farmacias');
  revalidatePath(`/farmacias/${pharmacyId}`);
  return { ok: true };
}

function mapAssignCommercialError(message: string, code?: string): string {
  const m = (message || '').toLowerCase();
  if (code === '42501' || m.includes('forbidden') || m.includes('42501')) {
    return 'No tienes permiso para asignar planes comerciales.';
  }
  if (m.includes('launch_slots_exhausted') || m.includes('no quedan plazas')) {
    return 'No quedan plazas de lanzamiento 2027 (máximo 20). Puedes asignar el plan a tarifa normal.';
  }
  if (m.includes('pilot_must_end_first')) {
    return 'Hay un piloto en curso. Finalízalo antes de asignar un plan de pago.';
  }
  // technical_plan_missing / unknown_commercial_sku / commercial_plan_requires_assign_rpc
  // → mapCommercialRpcError (mensajes en español, sin códigos técnicos).
  return mapCommercialRpcError(message, code) || mapChangePlanError(message, code);
}

function mapCommercialTransitionError(message: string, code?: string): string {
  const m = message.toLowerCase();
  if (code === '42501' || m.includes('permission') || m.includes('42501')) {
    return 'No tienes permiso para gestionar la suscripción de esta farmacia.';
  }
  if (m.includes('debes iniciar') || m.includes('28000')) {
    return 'Debes iniciar sesión para gestionar la suscripción.';
  }
  if (m.includes('acción comercial no reconocida')) {
    return 'Acción comercial no reconocida.';
  }
  if (m.includes('no hay suscripción')) {
    return 'No hay suscripción para esta farmacia.';
  }
  if (m.includes('ya está finalizada')) {
    return 'La suscripción ya está finalizada.';
  }
  if (m.includes('fin de periodo')) {
    return 'No hay fecha de fin de periodo válida. Usa cancelación inmediata o define el periodo.';
  }
  if (m.includes('programar la cancelación')) {
    return 'Solo se puede programar la cancelación con suscripción en prueba o activa.';
  }
  if (m.includes('iniciar gracia')) {
    return 'No se puede iniciar el periodo de gracia en el estado actual.';
  }
  if (m.includes('ya está suspendida')) {
    return 'La farmacia ya está suspendida.';
  }
  if (m.includes('archivada')) {
    return 'No se puede realizar esta acción sobre una farmacia archivada.';
  }
  if (m.includes('reactivar')) {
    return 'No hay estado comercial o de farmacia que reactivar.';
  }
  if (message && message.length < 200 && !message.includes('P0001')) {
    return message;
  }
  return 'No se ha podido completar la operación comercial. Inténtalo de nuevo.';
}

export type CommercialSubscriptionAction =
  | 'cancel_at_period_end'
  | 'cancel_now'
  | 'start_nonpayment_grace'
  | 'suspend_for_nonpayment'
  | 'reactivate';

/**
 * Transición comercial SuperAdmin vía ff_transition_pharmacy_subscription_v1 (029).
 * Requiere platform.pharmacies.write (RLS + RPC).
 */
export async function transitionPharmacySubscriptionAction(
  pharmacyId: string,
  action: CommercialSubscriptionAction,
  reason?: string | null
): Promise<UpdatePharmacyResult> {
  if (!pharmacyId) {
    return { ok: false, error: 'Farmacia no válida.' };
  }

  const allowed: CommercialSubscriptionAction[] = [
    'cancel_at_period_end',
    'cancel_now',
    'start_nonpayment_grace',
    'suspend_for_nonpayment',
    'reactivate',
  ];
  if (!allowed.includes(action)) {
    return { ok: false, error: 'Acción comercial no reconocida.' };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      ok: false,
      error: 'Debes iniciar sesión para gestionar la suscripción.',
    };
  }

  const { error } = await supabase.rpc(
    'ff_transition_pharmacy_subscription_v1',
    {
      p_pharmacy_id: pharmacyId,
      p_action: action,
      p_reason: reason?.trim() || null,
    }
  );

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[pharmacies] ff_transition_pharmacy_subscription_v1', {
        message: error.message,
        code: error.code,
        details: error.details,
      });
    }
    return {
      ok: false,
      error: mapCommercialTransitionError(error.message, error.code),
    };
  }

  revalidatePath('/farmacias');
  revalidatePath(`/farmacias/${pharmacyId}`);
  revalidatePath(`/f/${pharmacyId}`, 'layout');
  return { ok: true };
}
