/** Tipos alineados al esquema real (farmacias V1). Sin mocks. */

export type PharmacyStatus =
  | 'draft'
  | 'pending_contract'
  | 'contract_sent'
  | 'contract_signed'
  | 'pending_setup'
  | 'active'
  | 'suspended'
  | 'archived';

export type PlanKey = 'starter' | 'pro' | 'business' | 'enterprise';

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'paused'
  | 'cancelled'
  | 'expired';

export interface PlanSummary {
  id: string;
  key: string;
  name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface PharmacyListItem {
  id: string;
  name: string;
  legal_name: string | null;
  cif: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  province: string | null;
  status: PharmacyStatus;
  logo_color: string | null;
  /** `pharmacy_branding.logo_url`; null → iniciales en listado. */
  logo_url: string | null;
  created_at: string;
  plan: PlanSummary | null;
}

export interface PharmacyBranding {
  pharmacy_id: string;
  logo_url: string | null;
  primary_color: string | null;
  secondary_color: string | null;
  accent_color: string | null;
  font_family: string | null;
  border_radius: number | null;
  kiosk_wallpaper_url: string | null;
  welcome_message: string | null;
}

export interface PharmacySettings {
  pharmacy_id: string;
  visible_name: string | null;
  schedule: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  timezone: string;
  /** Nombre y apellidos del titular (alta). No es el contacto público. */
  titular_full_name?: string | null;
  /** Email con el que el titular entra. Distinto del público y del de facturación. */
  titular_access_email?: string | null;
}

export interface PharmacySubscription {
  id: string;
  status: SubscriptionStatus;
  provider: string;
  current_period_start: string | null;
  current_period_end: string | null;
  trial_start?: string | null;
  trial_end?: string | null;
  cancel_at_period_end?: boolean;
  cancelled_at?: string | null;
  grace_period_ends_at?: string | null;
  commercial_reason?: string | null;
  plan: PlanSummary | null;
}

/** Piloto comercial 15d (pharmacy_commercial_trials). */
export type PharmacyCommercialTrialStatus =
  | 'draft'
  | 'ready'
  | 'active'
  | 'extended'
  | 'ended'
  | 'converted'
  | 'cancelled';

export interface PharmacyCommercialTrial {
  id: string;
  program: string;
  status: PharmacyCommercialTrialStatus | string;
  prepared_at: string | null;
  activated_at: string | null;
  ends_at: string | null;
  ended_at: string | null;
  extension_used: boolean;
  subscription_id: string | null;
  /** Plan G/P/IA en prueba (migración 095+). */
  trial_plan_sku?: string | null;
}

export interface PharmacyDetail {
  id: string;
  name: string;
  legal_name: string | null;
  cif: string | null;
  /** Nº colegiado/a del farmacéutico titular (opcional). */
  titular_colegiado: string | null;
  /**
   * Código oficial de la oficina de farmacia (opcional).
   * Distinto de id interno, publicId, pairing kiosko y QR.
   */
  official_pharmacy_code: string | null;
  email: string | null;
  phone: string | null;
  web: string | null;
  address_line: string | null;
  postal_code: string | null;
  city: string | null;
  province: string | null;
  country: string;
  status: PharmacyStatus;
  logo_color: string | null;
  created_at: string;
  updated_at: string;
  suspended_at?: string | null;
  suspension_reason?: string | null;
  plan: PlanSummary | null;
  branding: PharmacyBranding | null;
  settings: PharmacySettings | null;
  subscription: PharmacySubscription | null;
  /** Piloto comercial abierto o el más reciente; null si no hay fila. */
  commercialTrial: PharmacyCommercialTrial | null;
}

/**
 * Modalidad del alta SuperAdmin.
 * `registrada` = sin contratación; `piloto` = prep comercial; G/P/IA se asignan después.
 */
export type CommercialOnboardingPlan =
  | 'registrada'
  | 'piloto'
  | 'general'
  | 'personalizado'
  | 'asistente_ia_personalizado';

export interface CreatePharmacyInput {
  name: string;
  /** Modalidad comercial. Preferida frente a plan_key legacy. */
  commercial_plan: CommercialOnboardingPlan;
  /**
   * @deprecated No usar en altas nuevas. El trial legacy 30d queda fuera del flujo.
   * Si se envía sin commercial_plan, se rechaza.
   */
  plan_key?: PlanKey;
  legal_name?: string;
  cif?: string;
  titular_colegiado?: string;
  /** Nombre y apellidos del titular. No sustituye al email público. */
  titular_full_name?: string;
  /** Email de acceso del titular. No es contacto público ni facturación. */
  titular_access_email?: string;
  official_pharmacy_code?: string;
  email?: string;
  phone?: string;
  web?: string;
  address_line?: string;
  postal_code?: string;
  city?: string;
  province?: string;
  country?: string;
  primary_color?: string;
  secondary_color?: string;
  welcome_message?: string;
  visible_name?: string;
  schedule?: string;
  settings_phone?: string;
  whatsapp?: string;
  settings_email?: string;
  logo_color?: string;
}

/** Campos editables de pharmacies (sin plan, status ni archivado). */
export interface UpdatePharmacyGeneralInput {
  titular_colegiado?: string | null;
  titular_full_name?: string | null;
  titular_access_email?: string | null;
  official_pharmacy_code?: string | null;
  name: string;
  legal_name?: string | null;
  cif?: string | null;
  email?: string | null;
  phone?: string | null;
  web?: string | null;
  address_line?: string | null;
  postal_code?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
}

/** Campos editables de pharmacy_branding. */
export interface UpdatePharmacyBrandingInput {
  primary_color?: string | null;
  secondary_color?: string | null;
  welcome_message?: string | null;
}

/** Campos editables de pharmacy_settings. */
export interface UpdatePharmacySettingsInput {
  visible_name?: string | null;
  schedule?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
}

export type MembershipStatus =
  | 'invited'
  | 'active'
  | 'suspended'
  | 'revoked';

export type PharmacyRoleKey =
  | 'PHARMACY_OWNER'
  | 'PHARMACY_ADMIN'
  | 'PHARMACIST'
  | 'STAFF';

export interface PharmacyRoleOption {
  id: string;
  key: PharmacyRoleKey;
  name: string;
}

export interface PharmacyMember {
  id: string;
  status: MembershipStatus;
  invited_at: string | null;
  /** null = nunca aceptó (p.ej. invitación cancelada); set = perteneció a la farmacia. */
  accepted_at: string | null;
  created_at: string;
  profile: {
    id: string;
    email: string;
    full_name: string | null;
  };
  role: {
    key: PharmacyRoleKey;
    name: string;
  };
}

export interface InvitePharmacyUserInput {
  pharmacyId: string;
  fullName: string;
  email: string;
  roleKey: PharmacyRoleKey;
}
