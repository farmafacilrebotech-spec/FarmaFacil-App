'use server';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import {
  getCurrentProfile,
  hasPlatformPermission,
} from '@/lib/auth/platform';
import {
  IMPLANTATION_CONCEPTS,
  PAYMENT_PROTECTED_PHARMACY_IDS,
  compensableImplantationRows,
  implantationCharge,
  paymentIsOpen,
  type ImplantationConcept,
  type ImplantationPaymentRow,
} from '@/lib/commercial/implantation-payments';

type ActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

async function requireImplantationManage(): Promise<ActionResult> {
  const quotes = await hasPlatformPermission(
    'platform.commercial_quotes.manage'
  );
  const subs = await hasPlatformPermission('platform.subscriptions.manage');
  if (!quotes.ok && !subs.ok) {
    return {
      ok: false,
      error: 'Sin permiso para registrar implantaciones.',
    };
  }
  return { ok: true };
}

function mapRow(raw: Record<string, unknown>): ImplantationPaymentRow {
  return {
    id: String(raw.id),
    pharmacyId: String(raw.pharmacy_id),
    concept: raw.concept as ImplantationConcept,
    netCents: Number(raw.net_cents) || 0,
    taxCents: Number(raw.tax_cents) || 0,
    totalCents: Number(raw.total_cents) || 0,
    amountPaidCents: Number(raw.amount_paid_cents) || 0,
    appliedCents: Number(raw.applied_cents) || 0,
    appliedToQuoteId: (raw.applied_to_quote_id as string | null) ?? null,
    paymentStatus: String(raw.payment_status ?? 'recorded'),
    paymentDate: String(raw.payment_date ?? ''),
    documentRef: (raw.document_ref as string | null) ?? null,
    isSimulation: raw.is_simulation === true,
    rectificationReason: (raw.rectification_reason as string | null) ?? null,
    rectifiedAt: (raw.rectified_at as string | null) ?? null,
  };
}

const PAYMENT_COLUMNS =
  'id, pharmacy_id, concept, net_cents, tax_cents, total_cents, amount_paid_cents, applied_cents, applied_to_quote_id, payment_status, payment_date, document_ref, is_simulation, rectification_reason, rectified_at, counts_as_commercial_income';

function guardPharmacy(pharmacyId: string): { ok: false; error: string } | null {
  if (PAYMENT_PROTECTED_PHARMACY_IDS.has(pharmacyId)) {
    return { ok: false, error: 'Esta farmacia no se modifica desde aquí.' };
  }
  return null;
}

export async function listPharmacyImplantationPaymentsAction(
  pharmacyId: string
): Promise<ActionResult<{ payments: ImplantationPaymentRow[] }>> {
  const perm = await requireImplantationManage();
  if (!perm.ok) return perm;
  if (!pharmacyId) return { ok: false, error: 'Farmacia no válida.' };

  const supabase = createClient();
  const { data, error } = await supabase
    .from('pharmacy_implantation_payments')
    .select(PAYMENT_COLUMNS)
    .eq('pharmacy_id', pharmacyId)
    .order('payment_date', { ascending: false });

  if (error) {
    console.error('[implantation] list', error.message);
    return { ok: false, error: 'No se han podido cargar las implantaciones.' };
  }

  return {
    ok: true,
    payments: (data ?? []).map((r) => mapRow(r as Record<string, unknown>)),
  };
}

async function pharmacyIsInternalTest(pharmacyId: string): Promise<boolean> {
  const supabase = createClient();
  const { data } = await supabase
    .from('pharmacy_settings')
    .select('extra')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  const extra = data?.extra;
  return Boolean(
    extra &&
      typeof extra === 'object' &&
      !Array.isArray(extra) &&
      (extra as Record<string, unknown>).internal_test === true
  );
}

export async function recordPharmacyImplantationPaymentAction(input: {
  pharmacyId: string;
  concept: ImplantationConcept;
  paymentDate?: string;
  documentRef?: string | null;
  notes?: string | null;
  trialId?: string | null;
  confirmed?: boolean;
}): Promise<ActionResult<{ paymentId: string }>> {
  const perm = await requireImplantationManage();
  if (!perm.ok) return perm;
  if (input.confirmed !== true) {
    return { ok: false, error: 'Confirma el pago antes de registrarlo.' };
  }

  const conceptDef = IMPLANTATION_CONCEPTS[input.concept];
  if (!conceptDef) {
    return { ok: false, error: 'Concepto de implantación no válido.' };
  }
  const pharmacyId = input.pharmacyId?.trim() ?? '';
  if (!pharmacyId) return { ok: false, error: 'Farmacia no válida.' };
  const blocked = guardPharmacy(pharmacyId);
  if (blocked) return blocked;

  const charge = implantationCharge(input.concept);
  const simulation = await pharmacyIsInternalTest(pharmacyId);
  const supabase = createClient();
  const { data: existing, error: existingError } = await supabase
    .from('pharmacy_implantation_payments')
    .select('id, payment_status, is_simulation')
    .eq('pharmacy_id', pharmacyId)
    .eq('concept', input.concept);
  if (existingError) {
    return { ok: false, error: 'No se han podido revisar los pagos existentes.' };
  }
  const duplicate = (existing ?? []).some((row) => {
    if (!paymentIsOpen(String(row.payment_status ?? ''))) return false;
    return simulation ? row.is_simulation === true : row.is_simulation !== true;
  });
  if (duplicate) {
    return {
      ok: false,
      error:
        'Ya hay un pago de este concepto. Rectifícalo si es erróneo; no se crea otro.',
    };
  }

  const profile = await getCurrentProfile();
  const by = profile.profile?.id ?? null;
  const countsAsIncome = simulation ? false : conceptDef.countsAsCommercialIncome;
  const { data, error } = await supabase
    .from('pharmacy_implantation_payments')
    .insert({
      pharmacy_id: pharmacyId,
      trial_id: input.trialId ?? null,
      concept: input.concept,
      net_cents: charge.netCents,
      tax_cents: charge.taxCents,
      total_cents: charge.totalCents,
      amount_paid_cents: charge.totalCents,
      payment_date: input.paymentDate?.trim() || new Date().toISOString().slice(0, 10),
      payment_status: 'recorded',
      document_ref: input.documentRef?.trim() || null,
      notes: simulation
        ? 'Simulación de farmacia de pruebas. No es ingreso, ni factura, ni plaza.'
        : input.notes?.trim() || null,
      counts_as_commercial_income: countsAsIncome,
      is_simulation: simulation,
      recorded_by: by,
    })
    .select('id')
    .maybeSingle();

  if (error || !data) {
    console.error('[implantation] insert', error?.message);
    return { ok: false, error: 'No se ha podido registrar el pago.' };
  }

  await supabase.from('pharmacy_implantation_payment_audit').insert({
    payment_id: data.id,
    pharmacy_id: pharmacyId,
    action: 'recorded',
    reason: simulation ? 'Simulación' : 'Registro confirmado',
    actor_id: by,
    after: {
      concept: input.concept,
      net_cents: charge.netCents,
      tax_cents: charge.taxCents,
      total_cents: charge.totalCents,
      is_simulation: simulation,
    },
  });

  revalidatePath(`/farmacias/${pharmacyId}`);
  revalidatePath(`/farmacias/${pharmacyId}/piloto`);
  revalidatePath('/tarifas');
  return { ok: true, paymentId: data.id as string };
}

export async function rectifyImplantationPaymentAction(input: {
  pharmacyId: string;
  paymentId: string;
  reason: string;
}): Promise<ActionResult> {
  const perm = await requireImplantationManage();
  if (!perm.ok) return perm;
  const pharmacyId = input.pharmacyId?.trim() ?? '';
  const paymentId = input.paymentId?.trim() ?? '';
  const reason = input.reason?.trim() ?? '';
  if (!pharmacyId || !paymentId) {
    return { ok: false, error: 'Falta el pago que hay que rectificar.' };
  }
  if (reason.length < 8) {
    return { ok: false, error: 'Indica el motivo de la rectificación.' };
  }
  const blocked = guardPharmacy(pharmacyId);
  if (blocked) return blocked;

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('pharmacy_implantation_payments')
    .select(PAYMENT_COLUMNS)
    .eq('id', paymentId)
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  if (error || !row) {
    return { ok: false, error: 'No se ha encontrado el pago.' };
  }
  if (!paymentIsOpen(String(row.payment_status ?? ''))) {
    return { ok: false, error: 'Este pago ya está rectificado.' };
  }
  if (Number(row.applied_cents) > 0) {
    return {
      ok: false,
      error: 'Este pago ya se aplicó a un presupuesto y no se anula desde aquí.',
    };
  }

  const profile = await getCurrentProfile();
  const by = profile.profile?.id ?? null;
  const { error: updateError } = await supabase
    .from('pharmacy_implantation_payments')
    .update({
      payment_status: 'void',
      counts_as_commercial_income: false,
      rectification_reason: reason,
      rectified_at: new Date().toISOString(),
      rectified_by: by,
    })
    .eq('id', paymentId)
    .eq('pharmacy_id', pharmacyId);
  if (updateError) {
    return { ok: false, error: 'No se ha podido rectificar el pago.' };
  }

  await supabase.from('pharmacy_implantation_payment_audit').insert({
    payment_id: paymentId,
    pharmacy_id: pharmacyId,
    action: 'rectified',
    reason,
    actor_id: by,
    before: row,
    after: { payment_status: 'void', counts_as_commercial_income: false },
  });

  revalidatePath(`/farmacias/${pharmacyId}`);
  revalidatePath(`/farmacias/${pharmacyId}/piloto`);
  revalidatePath('/tarifas');
  return { ok: true };
}

export async function setPharmacyInternalTestAction(input: {
  pharmacyId: string;
  enabled: boolean;
}): Promise<ActionResult> {
  const perm = await requireImplantationManage();
  if (!perm.ok) return perm;
  const pharmacyId = input.pharmacyId?.trim() ?? '';
  if (!pharmacyId) return { ok: false, error: 'Farmacia no válida.' };
  const blocked = guardPharmacy(pharmacyId);
  if (blocked) return blocked;

  const supabase = createClient();
  const { data: settings, error } = await supabase
    .from('pharmacy_settings')
    .select('extra')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  if (error || !settings) {
    return { ok: false, error: 'No se ha podido guardar la marca de pruebas.' };
  }
  const extra =
    settings.extra &&
    typeof settings.extra === 'object' &&
    !Array.isArray(settings.extra)
      ? { ...(settings.extra as Record<string, unknown>) }
      : {};
  extra.internal_test = input.enabled === true;
  const profile = await getCurrentProfile();
  const { error: updateError } = await supabase
    .from('pharmacy_settings')
    .update({ extra, updated_by: profile.profile?.id ?? null })
    .eq('pharmacy_id', pharmacyId);
  if (updateError) {
    return { ok: false, error: 'No se ha podido guardar la marca de pruebas.' };
  }
  revalidatePath(`/farmacias/${pharmacyId}/piloto`);
  return { ok: true };
}

/** Devolución simulada. No mueve dinero ni cierra el piloto. */
export async function simulateImplantationRefundAction(input: {
  pharmacyId: string;
  paymentId: string;
}): Promise<ActionResult> {
  const perm = await requireImplantationManage();
  if (!perm.ok) return perm;
  const pharmacyId = input.pharmacyId?.trim() ?? '';
  const paymentId = input.paymentId?.trim() ?? '';
  if (!pharmacyId || !paymentId) {
    return { ok: false, error: 'Falta el pago de la devolución simulada.' };
  }
  const blocked = guardPharmacy(pharmacyId);
  if (blocked) return blocked;
  if (!(await pharmacyIsInternalTest(pharmacyId))) {
    return {
      ok: false,
      error: 'Solo una farmacia de pruebas puede simular una devolución.',
    };
  }

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('pharmacy_implantation_payments')
    .select(PAYMENT_COLUMNS)
    .eq('id', paymentId)
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  if (error || !row) return { ok: false, error: 'No se ha encontrado el pago.' };
  if (row.is_simulation !== true) {
    return { ok: false, error: 'Solo se devuelve un pago simulado.' };
  }
  if (!paymentIsOpen(String(row.payment_status ?? ''))) {
    return { ok: false, error: 'Este pago ya no está abierto.' };
  }

  const profile = await getCurrentProfile();
  const by = profile.profile?.id ?? null;
  const reason = 'Devolución simulada. No hay transferencia ni factura.';
  const { error: updateError } = await supabase
    .from('pharmacy_implantation_payments')
    .update({
      payment_status: 'refunded',
      counts_as_commercial_income: false,
      rectification_reason: reason,
      rectified_at: new Date().toISOString(),
      rectified_by: by,
    })
    .eq('id', paymentId)
    .eq('pharmacy_id', pharmacyId);
  if (updateError) {
    return { ok: false, error: 'No se ha podido registrar la devolución simulada.' };
  }
  await supabase.from('pharmacy_implantation_payment_audit').insert({
    payment_id: paymentId,
    pharmacy_id: pharmacyId,
    action: 'rectified',
    reason,
    actor_id: by,
    before: row,
    after: { payment_status: 'refunded', counts_as_commercial_income: false },
  });
  revalidatePath(`/farmacias/${pharmacyId}/piloto`);
  revalidatePath('/tarifas');
  return { ok: true };
}

/** Pagos con saldo pendiente de compensar (para presupuestos). */
export async function getPendingImplantationCompensationAction(
  pharmacyId: string
): Promise<
  ActionResult<{
    pending: Array<{
      id: string;
      concept: ImplantationConcept;
      label: string;
      pendingCents: number;
    }>;
    totalPendingCents: number;
  }>
> {
  const list = await listPharmacyImplantationPaymentsAction(pharmacyId);
  if (!list.ok) return list;

  const pending = compensableImplantationRows(
    list.payments.map((p) => ({
      ...p,
      countsAsCommercialIncome: !p.isSimulation && p.concept !== 'kiosk_deposit',
    }))
  ).map((p) => ({
    id: p.id,
    concept: p.concept,
    label: IMPLANTATION_CONCEPTS[p.concept]?.label ?? p.concept,
    pendingCents: p.pendingCents,
  }));

  return {
    ok: true,
    pending,
    totalPendingCents: pending.reduce((s, p) => s + p.pendingCents, 0),
  };
}
