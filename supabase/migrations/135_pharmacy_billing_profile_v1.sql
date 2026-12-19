-- =============================================================================
-- 135_pharmacy_billing_profile_v1.sql
-- Perfil fiscal/bancario por farmacia + auditoría + firmante en contratos.
-- Completa emisor con representante. STAGING only. Sin NIF/IBAN inventados.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '135: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

-- Emisor: campos de representante (opcionales; no inventar valores)
ALTER TABLE public.platform_issuer_profile
  ADD COLUMN IF NOT EXISTS commercial_registry text,
  ADD COLUMN IF NOT EXISTS representative_name text,
  ADD COLUMN IF NOT EXISTS representative_nif text,
  ADD COLUMN IF NOT EXISTS representative_title text,
  ADD COLUMN IF NOT EXISTS bank_bic text,
  ADD COLUMN IF NOT EXISTS invoice_series_prefix text;

ALTER TABLE public.commercial_contracts
  ADD COLUMN IF NOT EXISTS pharmacy_signer_title text;

CREATE TABLE IF NOT EXISTS public.pharmacy_billing_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL UNIQUE REFERENCES public.pharmacies (id) ON DELETE CASCADE,
  -- Identificación fiscal
  commercial_name text,
  legal_name text,
  tax_id text,
  holder_type text CHECK (holder_type IS NULL OR holder_type IN ('individual', 'company')),
  representative_name text,
  representative_nif text,
  representative_title text,
  -- Domicilios
  establishment_address_line text,
  establishment_postal_code text,
  establishment_city text,
  establishment_province text,
  establishment_country text DEFAULT 'ES',
  fiscal_same_as_establishment boolean NOT NULL DEFAULT true,
  fiscal_address_line text,
  fiscal_postal_code text,
  fiscal_city text,
  fiscal_province text,
  fiscal_country text DEFAULT 'ES',
  billing_same_as_fiscal boolean NOT NULL DEFAULT true,
  billing_address_line text,
  billing_postal_code text,
  billing_city text,
  billing_province text,
  billing_country text DEFAULT 'ES',
  -- Contacto
  admin_contact_name text,
  admin_phone text,
  admin_email text,
  billing_email text,
  -- Banco / cobros (sin domiciliar automáticamente)
  bank_holder text,
  bank_iban text,
  bank_entity text,
  bank_bic text,
  payment_method text CHECK (
    payment_method IS NULL OR payment_method IN (
      'transfer', 'direct_debit', 'card', 'other'
    )
  ),
  billing_periodicity text CHECK (
    billing_periodicity IS NULL OR billing_periodicity IN ('monthly', 'annual')
  ),
  mandate_reference text,
  mandate_status text CHECK (
    mandate_status IS NULL OR mandate_status IN (
      'none', 'pending', 'active', 'revoked'
    )
  ) DEFAULT 'none',
  bank_data_effective_at date,
  notes text,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pharmacy_billing_profile_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.pharmacy_billing_profiles (id) ON DELETE SET NULL,
  pharmacy_id uuid REFERENCES public.pharmacies (id) ON DELETE SET NULL,
  changed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  effective_at timestamptz,
  before_row jsonb,
  after_row jsonb
);

CREATE INDEX IF NOT EXISTS pharmacy_billing_profile_audit_pharmacy_idx
  ON public.pharmacy_billing_profile_audit (pharmacy_id, changed_at DESC);

ALTER TABLE public.pharmacy_billing_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pharmacy_billing_profile_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pharmacy_billing_profiles_sa_select ON public.pharmacy_billing_profiles;
CREATE POLICY pharmacy_billing_profiles_sa_select
  ON public.pharmacy_billing_profiles FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.commercial_quotes.manage')
  );

DROP POLICY IF EXISTS pharmacy_billing_profiles_sa_write ON public.pharmacy_billing_profiles;
CREATE POLICY pharmacy_billing_profiles_sa_write
  ON public.pharmacy_billing_profiles FOR ALL TO authenticated
  USING (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
  )
  WITH CHECK (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
  );

DROP POLICY IF EXISTS pharmacy_billing_audit_sa_select ON public.pharmacy_billing_profile_audit;
CREATE POLICY pharmacy_billing_audit_sa_select
  ON public.pharmacy_billing_profile_audit FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR public.ff_has_platform_permission('platform.audit.read')
  );

DROP POLICY IF EXISTS pharmacy_billing_audit_sa_insert ON public.pharmacy_billing_profile_audit;
CREATE POLICY pharmacy_billing_audit_sa_insert
  ON public.pharmacy_billing_profile_audit FOR INSERT TO authenticated
  WITH CHECK (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
  );

GRANT SELECT, INSERT, UPDATE ON public.pharmacy_billing_profiles TO authenticated;
GRANT SELECT, INSERT ON public.pharmacy_billing_profile_audit TO authenticated;

COMMENT ON TABLE public.pharmacy_billing_profiles IS
  '135: datos fiscales/bancarios por farmacia. IBAN sensible; sin domiciliación automática.';
