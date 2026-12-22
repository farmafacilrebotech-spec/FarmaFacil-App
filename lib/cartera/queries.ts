import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';
import { canManageCommercialContracts } from '@/lib/contracts/queries';
import { canManageCommercialQuotes } from '@/lib/commercial/quote-queries';

import {
  PORTFOLIO_STAGES,
  type PortfolioAccountDetail,
  type PortfolioAccountListItem,
  type PortfolioIndicators,
  type PortfolioOpportunity,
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

function asDate(value: unknown): string | null {
  if (!value) return null;
  return String(value).slice(0, 10);
}

const LIST_SELECT =
  'id, display_name, tax_id, stage, source, city, province, postal_code, address, priority, owner_label, survey_done, pilot_interest, trial_30d, commercial_consent, management_software, employee_count, counter_count, last_contact_on, next_action, next_action_at, notes, pharmacy_id, updated_at';

export async function listPortfolioAccounts(): Promise<PortfolioAccountListItem[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_portfolio_accounts')
    .select(LIST_SELECT)
    .is('archived_at', null)
    .order('display_name', { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);

  const ids = (data ?? []).map((row) => row.id as string);
  const contactsByAccount = new Map<
    string,
    { email: string | null; name: string | null; phone: string | null }
  >();
  if (ids.length > 0) {
    const contacts = await supabase
      .from('commercial_portfolio_contacts')
      .select('account_id, full_name, email, phone, is_primary')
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
          phone: (contact.phone as string | null) ?? null,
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
      province: (row.province as string | null) ?? null,
      postalCode: (row.postal_code as string | null) ?? null,
      address: (row.address as string | null) ?? null,
      priority: (row.priority as string | null) ?? null,
      ownerLabel: (row.owner_label as string | null) ?? null,
      surveyDone: Boolean(row.survey_done),
      pilotInterest: (row.pilot_interest as string | null) ?? null,
      trial30d: (row.trial_30d as string | null) ?? null,
      commercialConsent:
        row.commercial_consent == null ? null : Boolean(row.commercial_consent),
      managementSoftware: (row.management_software as string | null) ?? null,
      employeeCount:
        row.employee_count == null ? null : Number(row.employee_count),
      counterCount: row.counter_count == null ? null : Number(row.counter_count),
      lastContactOn: asDate(row.last_contact_on),
      nextAction: (row.next_action as string | null) ?? null,
      nextActionAt: row.next_action_at ? String(row.next_action_at) : null,
      notes: (row.notes as string | null) ?? null,
      pharmacyLinked: Boolean(row.pharmacy_id),
      updatedAt: String(row.updated_at),
      primaryEmail: contact?.email ?? null,
      primaryName: contact?.name ?? null,
      primaryPhone: contact?.phone ?? null,
    };
  });
}

export async function getPortfolioIndicators(): Promise<PortfolioIndicators> {
  const accounts = await listPortfolioAccounts();
  const supabase = createClient();
  const pending = await supabase
    .from('commercial_portfolio_opportunities')
    .select('id', { count: 'exact', head: true })
    .is('account_id', null)
    .is('archived_at', null);
  if (pending.error) throw new Error(pending.error.message);

  return {
    pharmacies: accounts.length,
    contacted: accounts.filter((row) => row.stage !== 'prospect').length,
    inDemo: accounts.filter((row) => row.stage === 'demo').length,
    proposals: accounts.filter(
      (row) => row.stage === 'proposal' || row.stage === 'negotiation'
    ).length,
    pilotInterest: accounts.filter((row) =>
      (row.pilotInterest ?? '').toLowerCase().startsWith('s')
    ).length,
    pendingNextAction: accounts.filter((row) => Boolean(row.nextAction)).length,
    unlinkedOpportunities: pending.count ?? 0,
  };
}

export async function listPendingOpportunities(): Promise<PortfolioOpportunity[]> {
  return listOpportunities({ pendingOnly: true });
}

export async function listAccountOpportunities(
  accountId: string
): Promise<PortfolioOpportunity[]> {
  return listOpportunities({ accountId });
}

async function listOpportunities(filters: {
  pendingOnly?: boolean;
  accountId?: string;
}): Promise<PortfolioOpportunity[]> {
  const supabase = createClient();
  let query = supabase
    .from('commercial_portfolio_opportunities')
    .select(
      'id, account_id, received_at, person_name, email, phone, pharmacy_text, message, interest, priority, status, origin, follow_up_on, request_type, owner_label, notes, source'
    )
    .is('archived_at', null)
    .order('received_at', { ascending: false })
    .limit(300);
  if (filters.pendingOnly) query = query.is('account_id', null);
  if (filters.accountId) query = query.eq('account_id', filters.accountId);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const accountIds = Array.from(
    new Set(
      (data ?? [])
        .map((row) => row.account_id as string | null)
        .filter((id): id is string => Boolean(id))
    )
  );
  const names = new Map<string, string>();
  if (accountIds.length > 0) {
    const accounts = await supabase
      .from('commercial_portfolio_accounts')
      .select('id, display_name')
      .in('id', accountIds);
    if (accounts.error) throw new Error(accounts.error.message);
    for (const row of accounts.data ?? []) {
      names.set(row.id as string, row.display_name as string);
    }
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    accountId: (row.account_id as string | null) ?? null,
    accountName: row.account_id ? names.get(row.account_id as string) ?? null : null,
    receivedAt: String(row.received_at),
    personName: String(row.person_name),
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    pharmacyText: (row.pharmacy_text as string | null) ?? null,
    message: (row.message as string | null) ?? null,
    interest: (row.interest as string | null) ?? null,
    priority: (row.priority as string | null) ?? null,
    status: String(row.status ?? 'Nueva'),
    origin: (row.origin as string | null) ?? null,
    followUpOn: asDate(row.follow_up_on),
    requestType: (row.request_type as string | null) ?? null,
    ownerLabel: (row.owner_label as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    source: String(row.source ?? ''),
  }));
}

export async function listPortfolioAccountOptions(): Promise<
  { id: string; displayName: string }[]
> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('commercial_portfolio_accounts')
    .select('id, display_name')
    .is('archived_at', null)
    .order('display_name', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    displayName: row.display_name as string,
  }));
}

export async function getPortfolioAccount(
  id: string
): Promise<PortfolioAccountDetail | null> {
  const supabase = createClient();
  const account = await supabase
    .from('commercial_portfolio_accounts')
    .select(
      `${LIST_SELECT}, legal_name, main_problems, priority_solution, first_email_sent_on, origin_signup`
    )
    .eq('id', id)
    .is('archived_at', null)
    .maybeSingle();
  if (account.error) throw new Error(account.error.message);
  if (!account.data) return null;

  const [
    contacts,
    requests,
    events,
    surveys,
    followups,
    emails,
    demos,
    pilots,
    quotesReadable,
    contractsReadable,
  ] = await Promise.all([
    supabase
      .from('commercial_portfolio_contacts')
      .select(
        'id, full_name, role_label, email, phone, whatsapp, origin, notes, is_primary'
      )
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
    supabase
      .from('commercial_portfolio_surveys')
      .select(
        'id, answered_on, declared_name, owner_name, email, pilot_interest, trial_30d, commercial_consent, management_software, main_problems, priority_solution, review_status, internal_notes'
      )
      .eq('account_id', id)
      .order('answered_on', { ascending: false }),
    supabase
      .from('commercial_portfolio_followups')
      .select(
        'id, happened_on, action_type, owner_label, result, next_action, next_action_on, notes'
      )
      .eq('account_id', id)
      .order('happened_on', { ascending: false }),
    supabase
      .from('commercial_portfolio_emails')
      .select('id, happened_on, subject, recipient, status, notes')
      .eq('account_id', id)
      .order('happened_on', { ascending: false }),
    supabase
      .from('commercial_portfolio_demos')
      .select('id, scheduled_on, status, format, notes')
      .eq('account_id', id)
      .order('scheduled_on', { ascending: false }),
    supabase
      .from('commercial_portfolio_pilots')
      .select(
        'id, interest, trial_30d, campaign_type, send_eligible, block_reason, send_status, notes'
      )
      .eq('account_id', id),
    canManageCommercialQuotes(),
    canManageCommercialContracts(),
  ]);

  for (const result of [
    contacts,
    requests,
    events,
    surveys,
    followups,
    emails,
    demos,
    pilots,
  ]) {
    if (result.error) throw new Error(result.error.message);
  }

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

  const pharmacyId = (account.data.pharmacy_id as string | null) ?? null;
  const displayName = account.data.display_name as string;
  let quotes: PortfolioAccountDetail['quotes'] = [];
  let contracts: PortfolioAccountDetail['contracts'] = [];

  if (quotesReadable) {
    let quoteQuery = supabase
      .from('commercial_quotes')
      .select('id, reference_code, status, prospect_name, pharmacy_id')
      .order('created_at', { ascending: false })
      .limit(50);
    if (pharmacyId) {
      quoteQuery = quoteQuery.or(
        `pharmacy_id.eq.${pharmacyId},prospect_name.ilike.${displayName}`
      );
    } else {
      quoteQuery = quoteQuery.ilike('prospect_name', displayName);
    }
    const quoteRows = await quoteQuery;
    if (quoteRows.error) throw new Error(quoteRows.error.message);
    quotes = (quoteRows.data ?? []).map((row) => ({
      id: row.id as string,
      referenceCode: (row.reference_code as string | null) ?? null,
      status: String(row.status),
      prospectName: (row.prospect_name as string | null) ?? null,
    }));
  }

  if (contractsReadable) {
    const quoteIds = quotes.map((quote) => quote.id);
    if (pharmacyId || quoteIds.length > 0) {
      let contractQuery = supabase
        .from('commercial_contracts')
        .select('id, lifecycle_status, template_key, pharmacy_id, quote_id')
        .limit(50);
      if (pharmacyId && quoteIds.length > 0) {
        contractQuery = contractQuery.or(
          `pharmacy_id.eq.${pharmacyId},quote_id.in.(${quoteIds.join(',')})`
        );
      } else if (pharmacyId) {
        contractQuery = contractQuery.eq('pharmacy_id', pharmacyId);
      } else {
        contractQuery = contractQuery.in('quote_id', quoteIds);
      }
      const contractRows = await contractQuery;
      if (contractRows.error) throw new Error(contractRows.error.message);
      contracts = (contractRows.data ?? []).map((row) => ({
        id: row.id as string,
        lifecycleStatus: String(row.lifecycle_status),
        templateKey: String(row.template_key),
      }));
    }
  }

  return {
    id: account.data.id as string,
    displayName,
    legalName: (account.data.legal_name as string | null) ?? null,
    taxId: (account.data.tax_id as string | null) ?? null,
    city: (account.data.city as string | null) ?? null,
    province: (account.data.province as string | null) ?? null,
    postalCode: (account.data.postal_code as string | null) ?? null,
    address: (account.data.address as string | null) ?? null,
    stage: asStage(String(account.data.stage)),
    source: String(account.data.source ?? ''),
    notes: (account.data.notes as string | null) ?? null,
    nextAction: (account.data.next_action as string | null) ?? null,
    nextActionAt: account.data.next_action_at
      ? String(account.data.next_action_at)
      : null,
    pharmacyId,
    priority: (account.data.priority as string | null) ?? null,
    ownerLabel: (account.data.owner_label as string | null) ?? null,
    surveyDone: Boolean(account.data.survey_done),
    pilotInterest: (account.data.pilot_interest as string | null) ?? null,
    trial30d: (account.data.trial_30d as string | null) ?? null,
    commercialConsent:
      account.data.commercial_consent == null
        ? null
        : Boolean(account.data.commercial_consent),
    managementSoftware: (account.data.management_software as string | null) ?? null,
    employeeCount:
      account.data.employee_count == null
        ? null
        : Number(account.data.employee_count),
    counterCount:
      account.data.counter_count == null
        ? null
        : Number(account.data.counter_count),
    mainProblems: (account.data.main_problems as string | null) ?? null,
    prioritySolution: (account.data.priority_solution as string | null) ?? null,
    lastContactOn: asDate(account.data.last_contact_on),
    firstEmailSentOn: asDate(account.data.first_email_sent_on),
    originSignup: (account.data.origin_signup as string | null) ?? null,
    contacts: (contacts.data ?? []).map((row) => ({
      id: row.id as string,
      fullName: String(row.full_name),
      roleLabel: (row.role_label as string | null) ?? null,
      email: (row.email as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      whatsapp: (row.whatsapp as string | null) ?? null,
      origin: (row.origin as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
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
    surveys: (surveys.data ?? []).map((row) => ({
      id: row.id as string,
      answeredOn: asDate(row.answered_on),
      declaredName: (row.declared_name as string | null) ?? null,
      ownerName: (row.owner_name as string | null) ?? null,
      email: (row.email as string | null) ?? null,
      pilotInterest: (row.pilot_interest as string | null) ?? null,
      trial30d: (row.trial_30d as string | null) ?? null,
      commercialConsent:
        row.commercial_consent == null ? null : Boolean(row.commercial_consent),
      managementSoftware: (row.management_software as string | null) ?? null,
      mainProblems: (row.main_problems as string | null) ?? null,
      prioritySolution: (row.priority_solution as string | null) ?? null,
      reviewStatus: (row.review_status as string | null) ?? null,
      internalNotes: (row.internal_notes as string | null) ?? null,
    })),
    followups: (followups.data ?? []).map((row) => ({
      id: row.id as string,
      happenedOn: asDate(row.happened_on) ?? '',
      actionType: String(row.action_type),
      ownerLabel: (row.owner_label as string | null) ?? null,
      result: (row.result as string | null) ?? null,
      nextAction: (row.next_action as string | null) ?? null,
      nextActionOn: asDate(row.next_action_on),
      notes: (row.notes as string | null) ?? null,
    })),
    emails: (emails.data ?? []).map((row) => ({
      id: row.id as string,
      happenedOn: asDate(row.happened_on) ?? '',
      subject: String(row.subject),
      recipient: (row.recipient as string | null) ?? null,
      status: String(row.status) as PortfolioAccountDetail['emails'][number]['status'],
      notes: (row.notes as string | null) ?? null,
    })),
    demos: (demos.data ?? []).map((row) => ({
      id: row.id as string,
      scheduledOn: asDate(row.scheduled_on),
      status: String(row.status) as PortfolioAccountDetail['demos'][number]['status'],
      format: (row.format as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
    })),
    pilots: (pilots.data ?? []).map((row) => ({
      id: row.id as string,
      interest: (row.interest as string | null) ?? null,
      trial30d: (row.trial_30d as string | null) ?? null,
      campaignType: (row.campaign_type as string | null) ?? null,
      sendEligible: Boolean(row.send_eligible),
      blockReason: (row.block_reason as string | null) ?? null,
      sendStatus: String(row.send_status ?? 'no_enviado'),
      notes: (row.notes as string | null) ?? null,
    })),
    quotes,
    contracts,
    quotesReadable,
    contractsReadable,
  };
}
