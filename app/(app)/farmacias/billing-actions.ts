'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import {
  canWritePharmacyBilling,
  getPharmacyBillingProfile,
} from '@/lib/pharmacies/billing-profile-queries';
import {
  formToDbRow,
  type PharmacyBillingFormInput,
} from '@/lib/pharmacies/billing-profile';

function auditSafeRow(row: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!row) return null;
  const copy = { ...row };
  if (typeof copy.bank_iban === 'string' && copy.bank_iban) {
    const iban = String(copy.bank_iban).replace(/\s+/g, '');
    copy.bank_iban =
      iban.length > 8
        ? `${iban.slice(0, 4)}••••${iban.slice(-4)}`
        : '••••';
  }
  return copy;
}

export async function savePharmacyBillingProfileAction(input: {
  pharmacyId: string;
  form: PharmacyBillingFormInput;
}): Promise<{ ok: true; profileId: string } | { ok: false; error: string }> {
  if (!(await canWritePharmacyBilling())) {
    return {
      ok: false,
      error: 'Sin permiso para modificar datos de facturación.',
    };
  }

  const pharmacyId = input.pharmacyId?.trim();
  if (!pharmacyId) return { ok: false, error: 'Farmacia no indicada.' };

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Debes iniciar sesión.' };

  const { data: existing } = await supabase
    .from('pharmacy_billing_profiles')
    .select('*')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();

  const row = formToDbRow(input.form, user.id, {
    keepExistingIban: (existing?.bank_iban as string | null) ?? null,
  });

  let profileId = (existing?.id as string | undefined) ?? null;

  if (profileId) {
    const { error } = await supabase
      .from('pharmacy_billing_profiles')
      .update(row)
      .eq('id', profileId);
    if (error) {
      return { ok: false, error: 'No se ha podido guardar el perfil.' };
    }
  } else {
    const { data, error } = await supabase
      .from('pharmacy_billing_profiles')
      .insert({
        ...row,
        pharmacy_id: pharmacyId,
        created_by: user.id,
      })
      .select('id')
      .single();
    if (error || !data) {
      return { ok: false, error: 'No se ha podido crear el perfil.' };
    }
    profileId = data.id as string;
  }

  await supabase.from('pharmacy_billing_profile_audit').insert({
    profile_id: profileId,
    pharmacy_id: pharmacyId,
    changed_by: user.id,
    reason: input.form.reason?.trim() || 'actualizacion_superadmin',
    effective_at: new Date().toISOString(),
    before_row: auditSafeRow(existing as Record<string, unknown> | null),
    after_row: auditSafeRow({ ...row, id: profileId, pharmacy_id: pharmacyId }),
  });

  revalidatePath(`/farmacias/${pharmacyId}`);
  return { ok: true, profileId };
}

/**
 * Registra una solicitud de cambio (p. ej. en nombre del propietario)
 * sin aplicar los datos. SuperAdmin debe aplicar después con save.
 */
export async function registerBillingChangeRequestAction(input: {
  pharmacyId: string;
  requested: Partial<PharmacyBillingFormInput>;
  note?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canWritePharmacyBilling())) {
    return { ok: false, error: 'Sin permiso.' };
  }

  const loaded = await getPharmacyBillingProfile(input.pharmacyId);
  if (!loaded.ok) return loaded;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Debes iniciar sesión.' };

  await supabase.from('pharmacy_billing_profile_audit').insert({
    profile_id: loaded.profile.id,
    pharmacy_id: input.pharmacyId,
    changed_by: user.id,
    reason: `solicitud_propietario: ${input.note?.trim() || 'sin detalle'}`,
    effective_at: null,
    before_row: {
      legalName: loaded.profile.legalName,
      taxId: loaded.profile.taxId,
      billingEmail: loaded.profile.billingEmail,
      bankIbanMasked: loaded.profile.bankIbanMasked,
    },
    after_row: {
      pending: true,
      requested: input.requested,
    },
  });

  revalidatePath(`/farmacias/${input.pharmacyId}`);
  return { ok: true };
}
