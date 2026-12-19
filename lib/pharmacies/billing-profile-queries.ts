import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';
import {
  enrichBillingAuditEntry,
  type BillingAuditActor,
  type EnrichedBillingAuditEntry,
} from './billing-audit-display.ts';
import {
  mapBillingRow,
  type PharmacyBillingAuditEntry,
  type PharmacyBillingProfile,
} from './billing-profile.ts';

export async function canReadPharmacyBilling(): Promise<boolean> {
  for (const key of [
    'platform.pharmacies.read',
    'platform.subscriptions.manage',
    'platform.commercial_quotes.manage',
  ] as const) {
    const r = await hasPlatformPermission(key);
    if (r.ok) return true;
  }
  return false;
}

export async function canWritePharmacyBilling(): Promise<boolean> {
  const a = await hasPlatformPermission('platform.subscriptions.manage');
  if (a.ok) return true;
  const b = await hasPlatformPermission('platform.pharmacies.write');
  return b.ok;
}

export async function canRevealBankData(): Promise<boolean> {
  return canWritePharmacyBilling();
}

export async function getPharmacyBillingProfile(
  pharmacyId: string
): Promise<
  | { ok: true; profile: PharmacyBillingProfile; canRevealBank: boolean }
  | { ok: false; error: string }
> {
  if (!(await canReadPharmacyBilling())) {
    return { ok: false, error: 'Sin permiso para ver datos de facturación.' };
  }

  const revealBank = await canRevealBankData();
  const supabase = createClient();
  const { data, error } = await supabase
    .from('pharmacy_billing_profiles')
    .select('*')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();

  if (error) {
    return { ok: false, error: 'No se ha podido cargar el perfil de facturación.' };
  }

  return {
    ok: true,
    canRevealBank: revealBank,
    profile: mapBillingRow(data as Record<string, unknown> | null, {
      pharmacyId,
      revealBank,
    }),
  };
}

async function loadAuditActors(
  profileIds: string[]
): Promise<Map<string, BillingAuditActor>> {
  const map = new Map<string, BillingAuditActor>();
  if (profileIds.length === 0) return map;

  const supabase = createClient();
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, email, full_name, first_name, last_name')
    .in('id', profileIds);

  for (const p of profiles ?? []) {
    map.set(p.id as string, {
      id: p.id as string,
      email: (p.email as string | null) ?? null,
      fullName: (p.full_name as string | null) ?? null,
      firstName: (p.first_name as string | null) ?? null,
      lastName: (p.last_name as string | null) ?? null,
      roleLabel: null,
    });
  }

  const { data: roles } = await supabase
    .from('platform_user_roles')
    .select('profile_id, platform_roles ( key, name )')
    .in('profile_id', profileIds);

  for (const row of roles ?? []) {
    const pid = row.profile_id as string;
    const pr = row.platform_roles as
      | { key: string; name: string }
      | { key: string; name: string }[]
      | null;
    const role = Array.isArray(pr) ? pr[0] : pr;
    const actor = map.get(pid);
    if (actor && role?.name) {
      actor.roleLabel = role.name;
    }
  }

  return map;
}

export async function listPharmacyBillingAudit(
  pharmacyId: string,
  limit = 40
): Promise<
  | { ok: true; entries: EnrichedBillingAuditEntry[] }
  | { ok: false; error: string }
> {
  if (!(await canWritePharmacyBilling())) {
    const audit = await hasPlatformPermission('platform.audit.read');
    if (!audit.ok) {
      return { ok: false, error: 'Sin permiso para ver el historial.' };
    }
  }

  const supabase = createClient();
  const { data, error } = await supabase
    .from('pharmacy_billing_profile_audit')
    .select(
      'id, pharmacy_id, changed_by, changed_at, reason, effective_at, before_row, after_row'
    )
    .eq('pharmacy_id', pharmacyId)
    .order('changed_at', { ascending: false })
    .limit(limit);

  if (error) {
    return { ok: false, error: 'No se ha podido cargar el historial.' };
  }

  const raw: PharmacyBillingAuditEntry[] = (data ?? []).map((row) => ({
    id: row.id as string,
    pharmacyId: (row.pharmacy_id as string | null) ?? null,
    changedBy: (row.changed_by as string | null) ?? null,
    changedAt: row.changed_at as string,
    reason: (row.reason as string | null) ?? null,
    effectiveAt: (row.effective_at as string | null) ?? null,
    beforeRow: (row.before_row as Record<string, unknown> | null) ?? null,
    afterRow: (row.after_row as Record<string, unknown> | null) ?? null,
  }));

  const actorIds = Array.from(
    new Set(
      raw.map((e) => e.changedBy).filter((id): id is string => Boolean(id))
    )
  );
  const actors = await loadAuditActors(actorIds);

  return {
    ok: true,
    entries: raw.map((e) => enrichBillingAuditEntry(e, actors)),
  };
}
