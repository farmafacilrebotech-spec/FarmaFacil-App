-- =============================================================================
-- 136_commercial_invoice_drafts_v1.sql
-- Borradores/simulación de facturación SaaS. Sin emisión fiscal ni cobros.
-- STAGING only.
-- =============================================================================

DO $guard$
BEGIN
  IF lower(COALESCE(current_setting('app.ff_environment', true), '')) = 'production' THEN
    RAISE EXCEPTION '136: migración solo para STAGING (app.ff_environment=production).';
  END IF;
END
$guard$;

CREATE TABLE IF NOT EXISTS public.commercial_invoice_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pharmacy_id uuid NOT NULL REFERENCES public.pharmacies (id) ON DELETE CASCADE,
  quote_id uuid REFERENCES public.commercial_quotes (id) ON DELETE SET NULL,
  contract_id uuid REFERENCES public.commercial_contracts (id) ON DELETE SET NULL,
  implantation_payment_id uuid REFERENCES public.pharmacy_implantation_payments (id) ON DELETE SET NULL,
  draft_kind text NOT NULL CHECK (
    draft_kind IN (
      'recurring',
      'implantation_app',
      'implantation_kiosk',
      'initial',
      'kiosk_fee',
      'adjustment'
    )
  ),
  lifecycle_status text NOT NULL DEFAULT 'draft' CHECK (
    lifecycle_status IN ('draft', 'preview', 'simulated', 'void')
  ),
  currency text NOT NULL DEFAULT 'EUR',
  net_cents integer NOT NULL DEFAULT 0,
  tax_cents integer NOT NULL DEFAULT 0,
  total_cents integer NOT NULL DEFAULT 0,
  vat_bps integer NOT NULL DEFAULT 2100,
  period_start date,
  period_end date,
  billing_year integer,
  sequence_hint text,
  issuer_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  pharmacy_billing_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  lines_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  economics_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  missing_fields jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS commercial_invoice_drafts_pharmacy_idx
  ON public.commercial_invoice_drafts (pharmacy_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS commercial_invoice_drafts_dedupe_uidx
  ON public.commercial_invoice_drafts (
    pharmacy_id,
    draft_kind,
    COALESCE(period_start, '1900-01-01'::date),
    COALESCE(period_end, '1900-01-01'::date),
    lifecycle_status
  )
  WHERE lifecycle_status IN ('draft', 'preview', 'simulated');

ALTER TABLE public.commercial_invoice_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS commercial_invoice_drafts_sa_select ON public.commercial_invoice_drafts;
CREATE POLICY commercial_invoice_drafts_sa_select
  ON public.commercial_invoice_drafts FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.commercial_quotes.manage')
  );

DROP POLICY IF EXISTS commercial_invoice_drafts_sa_write ON public.commercial_invoice_drafts;
CREATE POLICY commercial_invoice_drafts_sa_write
  ON public.commercial_invoice_drafts FOR ALL TO authenticated
  USING (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.commercial_quotes.manage')
  )
  WITH CHECK (
    public.ff_has_platform_permission('platform.subscriptions.manage')
    OR public.ff_has_platform_permission('platform.commercial_quotes.manage')
  );

GRANT SELECT, INSERT, UPDATE ON public.commercial_invoice_drafts TO authenticated;

COMMENT ON TABLE public.commercial_invoice_drafts IS
  '136: borradores/simulación facturación SaaS. Sin emisión fiscal ni cobros reales.';
