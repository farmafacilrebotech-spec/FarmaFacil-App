'use server';

import { revalidatePath } from 'next/cache';

import { getCurrentProfile } from '@/lib/auth/platform';
import { canManagePortfolio } from '@/lib/cartera/queries';
import { normalizePublicPortfolioRequest } from '@/lib/cartera/public-request';
import {
  PORTFOLIO_PRIORITIES,
  PORTFOLIO_STAGES,
  type PortfolioStage,
} from '@/lib/cartera/types';
import { createClient } from '@/lib/supabase/server';

const EDITABLE_FIELDS = [
  'displayName',
  'legalName',
  'taxId',
  'city',
  'province',
  'postalCode',
  'address',
  'priority',
  'ownerLabel',
  'stage',
  'pilotInterest',
  'trial30d',
  'managementSoftware',
  'nextAction',
  'notes',
] as const;

type EditableField = (typeof EDITABLE_FIELDS)[number];

const FIELD_COLUMNS: Record<EditableField, string> = {
  displayName: 'display_name',
  legalName: 'legal_name',
  taxId: 'tax_id',
  city: 'city',
  province: 'province',
  postalCode: 'postal_code',
  address: 'address',
  priority: 'priority',
  ownerLabel: 'owner_label',
  stage: 'stage',
  pilotInterest: 'pilot_interest',
  trial30d: 'trial_30d',
  managementSoftware: 'management_software',
  nextAction: 'next_action',
  notes: 'notes',
};

function revalidateCartera(accountId?: string) {
  revalidatePath('/cartera');
  revalidatePath('/cartera/oportunidades');
  if (accountId) revalidatePath(`/cartera/${accountId}`);
}

export async function ingestPortfolioRequestAction(raw: unknown): Promise<
  { ok: true; accountId: string; duplicate: boolean } | { ok: false; error: string }
> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  const normalized = normalizePublicPortfolioRequest(raw);
  if (!normalized.ok) return normalized;

  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_portfolio_ingest_public_request', {
    p_payload: normalized.payload,
  });
  if (error) return { ok: false, error: error.message };
  const result = data as { account_id?: string; duplicate_request?: boolean } | null;
  if (!result?.account_id) {
    return { ok: false, error: 'No se ha podido registrar la solicitud.' };
  }
  revalidateCartera(result.account_id);
  return {
    ok: true,
    accountId: result.account_id,
    duplicate: Boolean(result.duplicate_request),
  };
}

export async function updatePortfolioFollowUpAction(input: {
  accountId: string;
  stage: string;
  notes: string;
  nextActionAt: string;
  nextAction?: string;
  priority?: string;
  ownerLabel?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  if (!PORTFOLIO_STAGES.includes(input.stage as PortfolioStage)) {
    return { ok: false, error: 'El estado comercial no es válido.' };
  }

  const supabase = createClient();
  const profile = await getCurrentProfile();
  const current = await supabase
    .from('commercial_portfolio_accounts')
    .select('stage, notes')
    .eq('id', input.accountId)
    .maybeSingle();
  if (current.error || !current.data) {
    return { ok: false, error: 'No se ha encontrado la farmacia de cartera.' };
  }

  const nextAction = input.nextActionAt.trim()
    ? new Date(input.nextActionAt).toISOString()
    : null;
  const updated = await supabase
    .from('commercial_portfolio_accounts')
    .update({
      stage: input.stage,
      notes: input.notes.trim() || null,
      next_action_at: nextAction,
      next_action: input.nextAction?.trim() || undefined,
      priority: input.priority?.trim() || undefined,
      owner_label: input.ownerLabel?.trim() || undefined,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.accountId);
  if (updated.error) return { ok: false, error: updated.error.message };

  if (current.data.stage !== input.stage) {
    await supabase.from('commercial_portfolio_events').insert({
      account_id: input.accountId,
      kind: 'stage',
      summary: `Estado comercial actualizado a ${input.stage}.`,
      created_by: profile.profile?.id ?? null,
    });
  }
  if ((current.data.notes ?? '') !== input.notes.trim()) {
    await supabase.from('commercial_portfolio_events').insert({
      account_id: input.accountId,
      kind: 'note',
      summary: 'Nota comercial actualizada.',
      created_by: profile.profile?.id ?? null,
    });
  }

  revalidateCartera(input.accountId);
  return { ok: true };
}

export async function updatePortfolioAccountFieldAction(input: {
  accountId: string;
  field: string;
  value: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  if (!EDITABLE_FIELDS.includes(input.field as EditableField)) {
    return { ok: false, error: 'Ese campo no se puede editar desde la tabla.' };
  }
  const field = input.field as EditableField;
  const value = input.value.trim();
  if (field === 'displayName' && !value) {
    return { ok: false, error: 'El nombre de la farmacia es obligatorio.' };
  }
  if (field === 'stage' && !PORTFOLIO_STAGES.includes(value as PortfolioStage)) {
    return { ok: false, error: 'El estado comercial no es válido.' };
  }
  if (
    field === 'priority' &&
    value &&
    !PORTFOLIO_PRIORITIES.includes(value as (typeof PORTFOLIO_PRIORITIES)[number])
  ) {
    return { ok: false, error: 'La prioridad no es válida.' };
  }

  const supabase = createClient();
  const profile = await getCurrentProfile();
  const updated = await supabase
    .from('commercial_portfolio_accounts')
    .update({
      [FIELD_COLUMNS[field]]: value || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.accountId)
    .is('archived_at', null);
  if (updated.error) return { ok: false, error: updated.error.message };

  await supabase.from('commercial_portfolio_events').insert({
    account_id: input.accountId,
    kind: field === 'stage' ? 'stage' : 'note',
    summary: 'Dato comercial actualizado desde la tabla.',
    created_by: profile.profile?.id ?? null,
  });
  revalidateCartera(input.accountId);
  return { ok: true };
}

export async function bulkUpdatePortfolioStageAction(input: {
  accountIds: string[];
  stage: string;
}): Promise<{ ok: true; updated: number } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  if (!PORTFOLIO_STAGES.includes(input.stage as PortfolioStage)) {
    return { ok: false, error: 'El estado comercial no es válido.' };
  }
  const ids = Array.from(new Set(input.accountIds)).filter(Boolean);
  if (ids.length === 0) {
    return { ok: false, error: 'Selecciona al menos una farmacia.' };
  }

  const supabase = createClient();
  const profile = await getCurrentProfile();
  const updated = await supabase
    .from('commercial_portfolio_accounts')
    .update({ stage: input.stage, updated_at: new Date().toISOString() })
    .in('id', ids)
    .is('archived_at', null)
    .select('id');
  if (updated.error) return { ok: false, error: updated.error.message };

  const rows = updated.data ?? [];
  if (rows.length > 0) {
    await supabase.from('commercial_portfolio_events').insert(
      rows.map((row) => ({
        account_id: row.id,
        kind: 'stage',
        summary: `Estado comercial actualizado en bloque a ${input.stage}.`,
        created_by: profile.profile?.id ?? null,
      }))
    );
  }
  revalidateCartera();
  return { ok: true, updated: rows.length };
}

export async function savePortfolioAccountDetailsAction(input: {
  accountId: string;
  displayName: string;
  legalName: string;
  taxId: string;
  city: string;
  province: string;
  postalCode: string;
  address: string;
  stage: string;
  priority: string;
  ownerLabel: string;
  pilotInterest: string;
  trial30d: string;
  managementSoftware: string;
  mainProblems: string;
  prioritySolution: string;
  nextAction: string;
  nextActionAt: string;
  notes: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  if (!input.displayName.trim()) {
    return { ok: false, error: 'El nombre de la farmacia es obligatorio.' };
  }
  if (!PORTFOLIO_STAGES.includes(input.stage as PortfolioStage)) {
    return { ok: false, error: 'El estado comercial no es válido.' };
  }

  const supabase = createClient();
  const nextActionAt = input.nextActionAt.trim()
    ? new Date(`${input.nextActionAt}T09:00:00`).toISOString()
    : null;
  const updated = await supabase
    .from('commercial_portfolio_accounts')
    .update({
      display_name: input.displayName.trim(),
      legal_name: input.legalName.trim() || null,
      tax_id: input.taxId.trim() || null,
      city: input.city.trim() || null,
      province: input.province.trim() || null,
      postal_code: input.postalCode.trim() || null,
      address: input.address.trim() || null,
      stage: input.stage,
      priority: input.priority.trim() || null,
      owner_label: input.ownerLabel.trim() || null,
      pilot_interest: input.pilotInterest.trim() || null,
      trial_30d: input.trial30d.trim() || null,
      management_software: input.managementSoftware.trim() || null,
      main_problems: input.mainProblems.trim() || null,
      priority_solution: input.prioritySolution.trim() || null,
      next_action: input.nextAction.trim() || null,
      next_action_at: nextActionAt,
      notes: input.notes.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.accountId)
    .is('archived_at', null);
  if (updated.error) return { ok: false, error: updated.error.message };
  revalidateCartera(input.accountId);
  return { ok: true };
}

export async function addPortfolioFollowupAction(input: {
  accountId: string;
  happenedOn: string;
  actionType: string;
  ownerLabel: string;
  result: string;
  nextAction: string;
  nextActionOn: string;
  notes: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  if (!input.actionType.trim()) {
    return { ok: false, error: 'Indica el tipo de acción.' };
  }
  const supabase = createClient();
  const inserted = await supabase.from('commercial_portfolio_followups').insert({
    account_id: input.accountId,
    happened_on: input.happenedOn || new Date().toISOString().slice(0, 10),
    action_type: input.actionType.trim(),
    owner_label: input.ownerLabel.trim() || null,
    result: input.result.trim() || null,
    next_action: input.nextAction.trim() || null,
    next_action_on: input.nextActionOn.trim() || null,
    notes: input.notes.trim() || null,
  });
  if (inserted.error) return { ok: false, error: inserted.error.message };

  await supabase
    .from('commercial_portfolio_accounts')
    .update({
      last_contact_on: input.happenedOn || new Date().toISOString().slice(0, 10),
      next_action: input.nextAction.trim() || null,
      next_action_at: input.nextActionOn.trim()
        ? new Date(`${input.nextActionOn}T09:00:00`).toISOString()
        : null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.accountId);

  revalidateCartera(input.accountId);
  return { ok: true };
}

export async function addPortfolioEmailLogAction(input: {
  accountId: string;
  subject: string;
  recipient: string;
  notes: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  if (!input.subject.trim()) {
    return { ok: false, error: 'Indica el asunto del email.' };
  }
  const supabase = createClient();
  const inserted = await supabase.from('commercial_portfolio_emails').insert({
    account_id: input.accountId,
    subject: input.subject.trim(),
    recipient: input.recipient.trim() || null,
    status: 'registrado',
    notes:
      input.notes.trim() ||
      'Registro interno. El envío desde Cartera todavía no está operativo.',
  });
  if (inserted.error) return { ok: false, error: inserted.error.message };
  revalidateCartera(input.accountId);
  return { ok: true };
}

export async function linkOpportunityToAccountAction(input: {
  opportunityId: string;
  accountId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  const supabase = createClient();
  const opportunity = await supabase
    .from('commercial_portfolio_opportunities')
    .select('id, account_id, person_name, email, phone')
    .eq('id', input.opportunityId)
    .maybeSingle();
  if (opportunity.error || !opportunity.data) {
    return { ok: false, error: 'No se ha encontrado la oportunidad.' };
  }
  const account = await supabase
    .from('commercial_portfolio_accounts')
    .select('id')
    .eq('id', input.accountId)
    .is('archived_at', null)
    .maybeSingle();
  if (account.error || !account.data) {
    return { ok: false, error: 'No se ha encontrado la farmacia de cartera.' };
  }

  const updated = await supabase
    .from('commercial_portfolio_opportunities')
    .update({
      account_id: input.accountId,
      status: 'Vinculada',
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.opportunityId);
  if (updated.error) return { ok: false, error: updated.error.message };

  if (opportunity.data.email) {
    const existing = await supabase
      .from('commercial_portfolio_contacts')
      .select('id')
      .eq('account_id', input.accountId)
      .ilike('email', opportunity.data.email)
      .is('archived_at', null)
      .maybeSingle();
    if (!existing.data) {
      await supabase.from('commercial_portfolio_contacts').insert({
        account_id: input.accountId,
        full_name: opportunity.data.person_name,
        email: opportunity.data.email,
        phone: opportunity.data.phone,
        is_primary: false,
      });
    }
  }

  await supabase.from('commercial_portfolio_events').insert({
    account_id: input.accountId,
    kind: 'request',
    summary:
      'Oportunidad vinculada a esta ficha. No se ha creado una farmacia operativa.',
  });
  revalidateCartera(input.accountId);
  return { ok: true };
}

export async function createAccountFromOpportunityAction(input: {
  opportunityId: string;
}): Promise<{ ok: true; accountId: string } | { ok: false; error: string }> {
  if (!(await canManagePortfolio())) {
    return { ok: false, error: 'No tienes permiso para gestionar la cartera.' };
  }
  const supabase = createClient();
  const opportunity = await supabase
    .from('commercial_portfolio_opportunities')
    .select(
      'id, account_id, person_name, email, phone, pharmacy_text, origin, interest'
    )
    .eq('id', input.opportunityId)
    .maybeSingle();
  if (opportunity.error || !opportunity.data) {
    return { ok: false, error: 'No se ha encontrado la oportunidad.' };
  }
  if (opportunity.data.account_id) {
    return { ok: true, accountId: opportunity.data.account_id as string };
  }

  const displayName =
    (opportunity.data.pharmacy_text as string | null)?.trim() ||
    String(opportunity.data.person_name);
  const created = await supabase
    .from('commercial_portfolio_accounts')
    .insert({
      display_name: displayName,
      stage: 'prospect',
      source: 'oportunidad',
      origin_signup: opportunity.data.origin,
      notes: opportunity.data.interest,
    })
    .select('id')
    .single();
  if (created.error || !created.data) {
    return { ok: false, error: created.error?.message ?? 'No se ha podido crear la ficha.' };
  }

  await supabase.from('commercial_portfolio_contacts').insert({
    account_id: created.data.id,
    full_name: opportunity.data.person_name,
    email: opportunity.data.email,
    phone: opportunity.data.phone,
    is_primary: true,
  });
  await supabase
    .from('commercial_portfolio_opportunities')
    .update({
      account_id: created.data.id,
      status: 'Vinculada',
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.opportunityId);
  await supabase.from('commercial_portfolio_events').insert({
    account_id: created.data.id,
    kind: 'created',
    summary:
      'Ficha de cartera creada desde una oportunidad pendiente. No se ha creado una farmacia operativa.',
  });

  revalidateCartera(created.data.id as string);
  return { ok: true, accountId: created.data.id as string };
}
