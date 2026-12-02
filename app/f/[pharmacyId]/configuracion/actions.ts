'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import { requireActivePharmacyMembership } from '@/lib/auth/access';

export type UpdateTenantPublicContactResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

/**
 * Propietario/admin: horario y contacto público (no identidad fiscal/visible_name).
 */
export async function updateTenantPublicContactAction(input: {
  pharmacyId: string;
  schedule: string;
  phone: string;
  whatsapp: string;
  email: string;
}): Promise<UpdateTenantPublicContactResult> {
  const pharmacyId = input.pharmacyId?.trim();
  if (!pharmacyId || !/^[0-9a-f-]{36}$/i.test(pharmacyId)) {
    return { ok: false, error: 'Farmacia no válida.' };
  }

  const gate = await requireActivePharmacyMembership(pharmacyId);
  if (!gate.ok) {
    return { ok: false, error: 'No tienes acceso a esta farmacia.' };
  }
  const role = gate.membership.roleKey;
  if (role !== 'PHARMACY_OWNER' && role !== 'PHARMACY_ADMIN') {
    return {
      ok: false,
      error: 'Solo el propietario o administrador pueden actualizar el horario y el contacto.',
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión.' };
  }

  const { data: canUpdate, error: permError } = await supabase.rpc(
    'ff_has_pharmacy_permission',
    {
      p_pharmacy_id: pharmacyId,
      p_permission_key: 'settings.update',
    }
  );
  if (permError || canUpdate !== true) {
    return {
      ok: false,
      error: 'No tienes permiso para actualizar la configuración.',
    };
  }

  const email = input.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'El correo no es válido.' };
  }

  const { error } = await supabase
    .from('pharmacy_settings')
    .update({
      schedule: input.schedule.trim() || null,
      phone: input.phone.trim() || null,
      whatsapp: input.whatsapp.trim() || null,
      email: email || null,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq('pharmacy_id', pharmacyId);

  if (error) {
    console.error('[tenant] public contact', error.message);
    return {
      ok: false,
      error: 'No se ha podido guardar. Inténtalo de nuevo.',
    };
  }

  revalidatePath(`/f/${pharmacyId}/configuracion`);
  revalidatePath(`/f/${pharmacyId}/asistente`);
  return { ok: true, message: 'Horario y contacto actualizados.' };
}
