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

export const PORTFOLIO_PRIORITIES = ['Alta', 'Media', 'Baja'] as const;
export type PortfolioPriority = (typeof PORTFOLIO_PRIORITIES)[number];

export type PortfolioAccountListItem = {
  id: string;
  displayName: string;
  taxId: string | null;
  stage: PortfolioStage;
  source: string;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  address: string | null;
  priority: string | null;
  ownerLabel: string | null;
  surveyDone: boolean;
  pilotInterest: string | null;
  trial30d: string | null;
  commercialConsent: boolean | null;
  managementSoftware: string | null;
  employeeCount: number | null;
  counterCount: number | null;
  lastContactOn: string | null;
  nextAction: string | null;
  nextActionAt: string | null;
  notes: string | null;
  pharmacyLinked: boolean;
  updatedAt: string;
  primaryEmail: string | null;
  primaryName: string | null;
  primaryPhone: string | null;
};

export type PortfolioIndicators = {
  pharmacies: number;
  contacted: number;
  inDemo: number;
  proposals: number;
  pilotInterest: number;
  pendingNextAction: number;
  unlinkedOpportunities: number;
};

export type PortfolioContact = {
  id: string;
  fullName: string;
  roleLabel: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  origin: string | null;
  notes: string | null;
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

export type PortfolioSurvey = {
  id: string;
  answeredOn: string | null;
  declaredName: string | null;
  ownerName: string | null;
  email: string | null;
  pilotInterest: string | null;
  trial30d: string | null;
  commercialConsent: boolean | null;
  managementSoftware: string | null;
  mainProblems: string | null;
  prioritySolution: string | null;
  reviewStatus: string | null;
  internalNotes: string | null;
};

export type PortfolioFollowup = {
  id: string;
  happenedOn: string;
  actionType: string;
  ownerLabel: string | null;
  result: string | null;
  nextAction: string | null;
  nextActionOn: string | null;
  notes: string | null;
};

export type PortfolioEmailLog = {
  id: string;
  happenedOn: string;
  subject: string;
  recipient: string | null;
  status: 'registrado' | 'pendiente_envio' | 'enviado_externo';
  notes: string | null;
};

export type PortfolioDemo = {
  id: string;
  scheduledOn: string | null;
  status: 'prevista' | 'realizada' | 'cancelada';
  format: string | null;
  notes: string | null;
};

export type PortfolioPilot = {
  id: string;
  interest: string | null;
  trial30d: string | null;
  campaignType: string | null;
  sendEligible: boolean;
  blockReason: string | null;
  sendStatus: string;
  notes: string | null;
};

export type PortfolioLinkedQuote = {
  id: string;
  referenceCode: string | null;
  status: string;
  prospectName: string | null;
};

export type PortfolioLinkedContract = {
  id: string;
  lifecycleStatus: string;
  templateKey: string;
};

export type PortfolioAccountDetail = {
  id: string;
  displayName: string;
  legalName: string | null;
  taxId: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  address: string | null;
  stage: PortfolioStage;
  source: string;
  notes: string | null;
  nextAction: string | null;
  nextActionAt: string | null;
  pharmacyId: string | null;
  priority: string | null;
  ownerLabel: string | null;
  surveyDone: boolean;
  pilotInterest: string | null;
  trial30d: string | null;
  commercialConsent: boolean | null;
  managementSoftware: string | null;
  employeeCount: number | null;
  counterCount: number | null;
  mainProblems: string | null;
  prioritySolution: string | null;
  lastContactOn: string | null;
  firstEmailSentOn: string | null;
  originSignup: string | null;
  contacts: PortfolioContact[];
  consents: PortfolioConsent[];
  requests: PortfolioRequest[];
  events: PortfolioEvent[];
  surveys: PortfolioSurvey[];
  followups: PortfolioFollowup[];
  emails: PortfolioEmailLog[];
  demos: PortfolioDemo[];
  pilots: PortfolioPilot[];
  quotes: PortfolioLinkedQuote[];
  contracts: PortfolioLinkedContract[];
  quotesReadable: boolean;
  contractsReadable: boolean;
};

export type PortfolioOpportunity = {
  id: string;
  accountId: string | null;
  accountName: string | null;
  receivedAt: string;
  personName: string;
  email: string | null;
  phone: string | null;
  pharmacyText: string | null;
  message: string | null;
  interest: string | null;
  priority: string | null;
  status: string;
  origin: string | null;
  followUpOn: string | null;
  requestType: string | null;
  ownerLabel: string | null;
  notes: string | null;
  source: string;
};
