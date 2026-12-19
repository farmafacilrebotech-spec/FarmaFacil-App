-- Rectificación auditada y simulaciones de farmacias de pruebas.
-- No activa pilotos, no emite facturas y no devuelve dinero.

ALTER TABLE public.pharmacy_implantation_payments
  ADD COLUMN IF NOT EXISTS is_simulation boolean NOT NULL DEFAULT false;

ALTER TABLE public.pharmacy_implantation_payments
  ADD COLUMN IF NOT EXISTS rectified_at timestamptz;

ALTER TABLE public.pharmacy_implantation_payments
  ADD COLUMN IF NOT EXISTS rectified_by uuid REFERENCES auth.users (id) ON DELETE SET NULL;

ALTER TABLE public.pharmacy_implantation_payments
  ADD COLUMN IF NOT EXISTS rectification_reason text;

ALTER TABLE public.pharmacy_implantation_payments
  DROP CONSTRAINT IF EXISTS pharmacy_implantation_payments_simulation_not_income_chk;

ALTER TABLE public.pharmacy_implantation_payments
  ADD CONSTRAINT pharmacy_implantation_payments_simulation_not_income_chk
  CHECK (is_simulation = false OR counts_as_commercial_income = false);

COMMENT ON COLUMN public.pharmacy_implantation_payments.is_simulation IS
  'Pago simulado de una farmacia de pruebas. No es ingreso, ni factura, ni plaza.';

CREATE TABLE IF NOT EXISTS public.pharmacy_implantation_payment_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.pharmacy_implantation_payments (id) ON DELETE CASCADE,
  pharmacy_id uuid NOT NULL REFERENCES public.pharmacies (id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action = ANY (ARRAY['recorded', 'rectified'])),
  reason text,
  actor_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pharmacy_implantation_payment_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pharmacy_implantation_payment_audit_select
  ON public.pharmacy_implantation_payment_audit;
CREATE POLICY pharmacy_implantation_payment_audit_select
  ON public.pharmacy_implantation_payment_audit
  FOR SELECT TO authenticated
  USING (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.commercial_quotes.manage')
  );

DROP POLICY IF EXISTS pharmacy_implantation_payment_audit_insert
  ON public.pharmacy_implantation_payment_audit;
CREATE POLICY pharmacy_implantation_payment_audit_insert
  ON public.pharmacy_implantation_payment_audit
  FOR INSERT TO authenticated
  WITH CHECK (
    public.ff_has_platform_permission('platform.commercial_quotes.manage')
    OR public.ff_has_platform_permission('platform.subscriptions.manage')
  );

GRANT SELECT, INSERT ON public.pharmacy_implantation_payment_audit TO authenticated;
