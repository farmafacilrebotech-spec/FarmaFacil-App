import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';

import {
  PORTFOLIO_STAGES,
  type PortfolioAccountDetail,
  type PortfolioAccountListItem,
  type PortfolioStage,
} from './types';

export async function canManagePortfolio(): Promise<boolean> {
  const result = await hasPlatformPermission('platform.commercial_portfolio.manage');
  return result.ok;
}

function asStage(value: string): PortfolioStage {
  return PORTFOLIO_STAGES.includes(value as PortfolioStage)
    ? (value as PortfolioStage)
    : 'prospect';
}

export async function listPortfolioAccounts(filters: {
  q?: string;
  stage?: string;
}): Promise<PortfolioAccountListItem[]> {
  const supabase = createClient();
  let query = supabase
    .from('commercial_portfolio_accounts')
    .select('id, display_name, tax_id, stage, source, city, updated_at')
    .is('archived_at', null)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (filters.stage && PORTFOLIO_STAGES.includes(filters.stage as PortfolioStage)) {
    query = query.eq('stage', filters.stage);
  }
  if (filters.q) {
    query = query.ilike('display_name', `%${filters.q}%`);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const ids = (data ?? []).map((row) => row.id as string);
  const contactsByAccount = new Map<string, { email: string | null; name: string | null }>();
  if (ids.length > 0) {
    const contacts = await supabase
      .from('commercial_portfolio_contacts')
      .select('account_id, full_name, email, is_primary')
      .in('account_id', ids)
      .is('archived_at', null);
    if (contacts.error) throw new Error(contacts.error.message);
    for (const contact of contacts.data ?? []) {
      const accountId = contact.account_id as string;
      const current = contactsByAccount.get(accountId);
      if (!current || contact.is_primary) {
        contactsByAccount.set(accountId, {
          email: (contact.email as string | null) ?? null,
          name: (contact.full_name as string | null) ?? null,
        });
      }
    }
  }

  return (data ?? []).map((row) => {
    const contact = contactsByAccount.get(row.id as string);
    return {
      id: row.id as string,
      displayName: row.display_name as string,
      taxId: (row.tax_id as string | null) ?? null,
      stage: asStage(String(row.stage)),
      source: String(row.source ?? ''),
      city: (row.city as string | null) ?? null,
      updatedAt: String(row.updated_at),
      primaryEmail: contact?.email ?? null,
      primaryName: contact?.name ?? null,
    };
  });
}

export async function getPortfolioAccount(
  id: string
): Promise<PortfolioAccountDetail | null> {
  const supabase = createClient();
  const account = await supabase
    .from('commercial_portfolio_accounts')
    .select(
      'id, display_name, legal_name, tax_id, city, province, stage, source, notes, next_action_at, pharmacy_id'
    )
    .eq('id', id)
    .is('archived_at', null)
    .maybeSingle();
  if (account.error) throw new Error(account.error.message);
  if (!account.data) return null;

  const [contacts, requests, events] = await Promise.all([
    supabase
      .from('commercial_portfolio_contacts')
      .select('id, full_name, email, phone, is_primary')
      .eq('account_id', id)
      .is('archived_at', null)
      .order('is_primary', { ascending: false }),
    supabase
      .from('commercial_portfolio_requests')
      .select(
        'id, formulario, source, interest, message, origin, medium, campaign, privacy_accepted, promotional_consent, submitted_at'
      )
      .eq('account_id', id)
      .order('submitted_at', { ascending: false }),
    supabase
      .from('commercial_portfolio_events')
      .select('id, kind, summary, created_at')
      .eq('account_id', id)
      .order('created_at', { ascending: false }),
  ]);
  if (contacts.error) throw new Error(contacts.error.message);
  if (requests.error) throw new Error(requests.error.message);
  if (events.error) throw new Error(events.error.message);

  const contactIds = (contacts.data ?? []).map((row) => row.id as string);
  let consents: PortfolioAccountDetail['consents'] = [];
  if (contactIds.length > 0) {
    const consentRows = await supabase
      .from('commercial_portfolio_consents')
      .select('id, contact_id, channel, basis, granted, source, evidence, created_at')
      .in('contact_id', contactIds)
      .order('created_at', { ascending: false });
    if (consentRows.error) throw new Error(consentRows.error.message);
    consents = (consentRows.data ?? []).map((row) => ({
      id: row.id as string,
      contactId: row.contact_id as string,
      channel: String(row.channel),
      basis: String(row.basis),
      granted: Boolean(row.granted),
      source: String(row.source),
      evidence: (row.evidence as string | null) ?? null,
      createdAt: String(row.created_at),
    }));
  }

  return {
    id: account.data.id as string,
    displayName: account.data.display_name as string,
    legalName: (account.data.legal_name as string | null) ?? null,
    taxId: (account.data.tax_id as string | null) ?? null,
    city: (account.data.city as string | null) ?? null,
    province: (account.data.province as string | null) ?? null,
    stage: asStage(String(account.data.stage)),
    source: String(account.data.source ?? ''),
    notes: (account.data.notes as string | null) ?? null,
    nextActionAt: (account.data.next_action_at as string | null) ?? null,
    pharmacyId: (account.data.pharmacy_id as string | null) ?? null,
    contacts: (contacts.data ?? []).map((row) => ({
      id: row.id as string,
      fullName: String(row.full_name),
      email: (row.email as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      isPrimary: Boolean(row.is_primary),
    })),
    consents,
    requests: (requests.data ?? []).map((row) => ({
      id: row.id as string,
      formulario: String(row.formulario),
      source: String(row.source),
      interest: (row.interest as string | null) ?? null,
      message: (row.message as string | null) ?? null,
      origin: (row.origin as string | null) ?? null,
      medium: (row.medium as string | null) ?? null,
      campaign: (row.campaign as string | null) ?? null,
      privacyAccepted: Boolean(row.privacy_accepted),
      promotionalConsent: Boolean(row.promotional_consent),
      submittedAt: String(row.submitted_at),
    })),
    events: (events.data ?? []).map((row) => ({
      id: row.id as string,
      kind: String(row.kind),
      summary: String(row.summary),
      createdAt: String(row.created_at),
    })),
  };
}
