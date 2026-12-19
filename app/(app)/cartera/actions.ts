'use server';

import { revalidatePath } from 'next/cache';

import { getCurrentProfile } from '@/lib/auth/platform';
import { canManagePortfolio } from '@/lib/cartera/queries';
import { normalizePublicPortfolioRequest } from '@/lib/cartera/public-request';
import { PORTFOLIO_STAGES, type PortfolioStage } from '@/lib/cartera/types';
import { createClient } from '@/lib/supabase/server';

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
  revalidatePath('/cartera');
  revalidatePath(`/cartera/${result.account_id}`);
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
    return { ok: false, error: 'No se ha encontrado la oportunidad.' };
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
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.accountId);
  if (updated.error) return { ok: false, error: updated.error.message };

  if (current.data.stage !== input.stage) {
    await supabase.from('commercial_portfolio_events').insert({
      account_id: input.accountId,
      kind: 'stage',
      summary: `Estado comercial: ${current.data.stage} → ${input.stage}.`,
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

  revalidatePath('/cartera');
  revalidatePath(`/cartera/${input.accountId}`);
  return { ok: true };
}
