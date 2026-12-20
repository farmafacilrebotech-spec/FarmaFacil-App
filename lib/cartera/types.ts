export const PORTFOLIO_STAGES = [
  'prospect',
  'contacted',
  'demo',
  'proposal',
  'negotiation',
  'won',
  'lost',
  'on_hold',
] as const;

export type PortfolioStage = (typeof PORTFOLIO_STAGES)[number];

export const PORTFOLIO_STAGE_LABELS: Record<PortfolioStage, string> = {
  prospect: 'Prospecto',
  contacted: 'Contactada',
  demo: 'Demostración',
  proposal: 'Propuesta',
  negotiation: 'Negociación',
  won: 'Ganada',
  lost: 'Perdida',
  on_hold: 'En espera',
};

export type PortfolioAccountListItem = {
  id: string;
  displayName: string;
  taxId: string | null;
  stage: PortfolioStage;
  source: string;
  city: string | null;
  updatedAt: string;
  primaryEmail: string | null;
  primaryName: string | null;
};

export type PortfolioContact = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
};

export type PortfolioConsent = {
  id: string;
  contactId: string;
  channel: string;
  basis: string;
  granted: boolean;
  source: string;
  evidence: string | null;
  createdAt: string;
};

export type PortfolioRequest = {
  id: string;
  formulario: string;
  source: string;
  interest: string | null;
  message: string | null;
  origin: string | null;
  medium: string | null;
  campaign: string | null;
  privacyAccepted: boolean;
  promotionalConsent: boolean;
  submittedAt: string;
};

export type PortfolioEvent = {
  id: string;
  kind: string;
  summary: string;
  createdAt: string;
};

export type PortfolioAccountDetail = {
  id: string;
  displayName: string;
  legalName: string | null;
  taxId: string | null;
  city: string | null;
  province: string | null;
  stage: PortfolioStage;
  source: string;
  notes: string | null;
  nextActionAt: string | null;
  pharmacyId: string | null;
  contacts: PortfolioContact[];
  consents: PortfolioConsent[];
  requests: PortfolioRequest[];
  events: PortfolioEvent[];
};
