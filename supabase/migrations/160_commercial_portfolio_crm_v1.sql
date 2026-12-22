-- =============================================================================
-- 160_commercial_portfolio_crm_v1.sql
-- Amplía la cartera comercial para la ficha y la tabla. No crea farmacias
-- operativas. Pensada para STAGING. No escribe en Google Sheets.
-- =============================================================================

ALTER TABLE public.commercial_portfolio_accounts
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS priority text,
  ADD COLUMN IF NOT EXISTS owner_label text,
  ADD COLUMN IF NOT EXISTS survey_done boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pilot_interest text,
  ADD COLUMN IF NOT EXISTS trial_30d text,
  ADD COLUMN IF NOT EXISTS commercial_consent boolean,
  ADD COLUMN IF NOT EXISTS management_software text,
  ADD COLUMN IF NOT EXISTS employee_count integer,
  ADD COLUMN IF NOT EXISTS counter_count integer,
  ADD COLUMN IF NOT EXISTS main_problems text,
  ADD COLUMN IF NOT EXISTS priority_solution text,
  ADD COLUMN IF NOT EXISTS first_email_sent_on date,
  ADD COLUMN IF NOT EXISTS last_contact_on date,
  ADD COLUMN IF NOT EXISTS next_action text,
  ADD COLUMN IF NOT EXISTS origin_signup text;

CREATE UNIQUE INDEX IF NOT EXISTS commercial_portfolio_accounts_external_uidx
  ON public.commercial_portfolio_accounts (external_id)
  WHERE external_id IS NOT NULL AND archived_at IS NULL;

ALTER TABLE public.commercial_portfolio_contacts
  ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS origin text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS external_id text;

CREATE TABLE IF NOT EXISTS public.commercial_portfolio_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text,
  account_id uuid REFERENCES public.commercial_portfolio_accounts (id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  person_name text NOT NULL,
  email text,
  phone text,
  pharmacy_text text,
  message text,
  interest text,
  priority text,
  status text NOT NULL DEFAULT 'Nueva',
  origin text,
  follow_up_on date,
  request_type text,
  owner_label text,
  notes text,
  source text NOT NULL DEFAULT 'manual',
  is_demo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT commercial_portfolio_opportunities_name_chk
    CHECK (char_length(btrim(person_name)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS commercial_portfolio_opportunities_external_uidx
  ON public.commercial_portfolio_opportunities (external_id)
  WHERE external_id IS NOT NULL AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS commercial_portfolio_opportunities_pending_idx
  ON public.commercial_portfolio_opportunities (received_at DESC)
  WHERE account_id IS NULL AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.commercial_portfolio_surveys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text,
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  answered_on date,
  declared_name text,
  owner_name text,
  email text,
  province text,
  city text,
  pilot_interest text,
  trial_30d text,
  commercial_consent boolean,
  management_software text,
  main_problems text,
  priority_solution text,
  review_status text,
  internal_notes text,
  source text NOT NULL DEFAULT 'manual',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS commercial_portfolio_surveys_external_uidx
  ON public.commercial_portfolio_surveys (external_id)
  WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.commercial_portfolio_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id text,
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  opportunity_id uuid
    REFERENCES public.commercial_portfolio_opportunities (id) ON DELETE SET NULL,
  happened_on date NOT NULL DEFAULT CURRENT_DATE,
  action_type text NOT NULL,
  owner_label text,
  result text,
  next_action text,
  next_action_on date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS commercial_portfolio_followups_external_uidx
  ON public.commercial_portfolio_followups (external_id)
  WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.commercial_portfolio_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  happened_on date NOT NULL DEFAULT CURRENT_DATE,
  subject text NOT NULL,
  recipient text,
  status text NOT NULL DEFAULT 'registrado',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commercial_portfolio_emails_status_chk
    CHECK (status IN ('registrado', 'pendiente_envio', 'enviado_externo'))
);

CREATE TABLE IF NOT EXISTS public.commercial_portfolio_demos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  scheduled_on date,
  status text NOT NULL DEFAULT 'prevista',
  format text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commercial_portfolio_demos_status_chk
    CHECK (status IN ('prevista', 'realizada', 'cancelada'))
);

CREATE TABLE IF NOT EXISTS public.commercial_portfolio_pilots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  interest text,
  trial_30d text,
  campaign_type text,
  send_eligible boolean NOT NULL DEFAULT false,
  block_reason text,
  send_status text NOT NULL DEFAULT 'no_enviado',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.commercial_portfolio_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_surveys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_demos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_pilots ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'commercial_portfolio_opportunities',
    'commercial_portfolio_surveys',
    'commercial_portfolio_followups',
    'commercial_portfolio_emails',
    'commercial_portfolio_demos',
    'commercial_portfolio_pilots'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_manage ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY %I_manage ON public.%I FOR ALL TO authenticated
       USING (public.ff_has_platform_permission(''platform.commercial_portfolio.manage''))
       WITH CHECK (public.ff_has_platform_permission(''platform.commercial_portfolio.manage''))',
      t, t
    );
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated',
      t
    );
  END LOOP;
END $$;

COMMENT ON TABLE public.commercial_portfolio_opportunities IS
  'Solicitudes comerciales. account_id nulo = pendiente de vincular a una farmacia de cartera. No crea tenant.';
COMMENT ON TABLE public.commercial_portfolio_pilots IS
  'Interés comercial de piloto. No activa un piloto operativo ni una farmacia.';
