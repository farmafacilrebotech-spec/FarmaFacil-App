-- =============================================================================
-- 138_commercial_quote_draft_edit_v1.sql
-- Edición de presupuestos en borrador + linaje de revisiones.
-- STAGING only hasta autorización explícita. No toca tarifas ni cobros.
-- =============================================================================

-- Linaje de revisiones (presupuesto enviado → nueva revisión trazable).
ALTER TABLE public.commercial_quotes
  ADD COLUMN IF NOT EXISTS supersedes_quote_id uuid
    REFERENCES public.commercial_quotes (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS revision_number integer NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS commercial_quotes_supersedes_idx
  ON public.commercial_quotes (supersedes_quote_id)
  WHERE supersedes_quote_id IS NOT NULL;

COMMENT ON COLUMN public.commercial_quotes.supersedes_quote_id IS
  '138: presupuesto anterior que esta fila revisa (enviados). NULL en altas nuevas.';
COMMENT ON COLUMN public.commercial_quotes.revision_number IS
  '138: nº de revisión (1 = original). Se incrementa al revisar un enviado.';

-- Borradores: permitir actualizar snapshot e importes. Resto de estados: inmutables.
CREATE OR REPLACE FUNCTION public.ff_commercial_quotes_protect_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  -- Borrador editable: conserva reference_code; el contenido se puede actualizar.
  IF OLD.status = 'draft' THEN
    RETURN NEW;
  END IF;

  IF NEW.tariff_version_id IS DISTINCT FROM OLD.tariff_version_id
     OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
     OR NEW.commercial_sku_key IS DISTINCT FROM OLD.commercial_sku_key
     OR NEW.billing_interval IS DISTINCT FROM OLD.billing_interval
     OR NEW.kiosk_count IS DISTINCT FROM OLD.kiosk_count
     OR NEW.one_time_net_cents IS DISTINCT FROM OLD.one_time_net_cents
     OR NEW.one_time_vat_cents IS DISTINCT FROM OLD.one_time_vat_cents
     OR NEW.one_time_gross_cents IS DISTINCT FROM OLD.one_time_gross_cents
     OR NEW.recurring_net_cents IS DISTINCT FROM OLD.recurring_net_cents
     OR NEW.recurring_vat_cents IS DISTINCT FROM OLD.recurring_vat_cents
     OR NEW.recurring_gross_cents IS DISTINCT FROM OLD.recurring_gross_cents
     OR NEW.first_year_net_cents IS DISTINCT FROM OLD.first_year_net_cents
     OR NEW.first_year_vat_cents IS DISTINCT FROM OLD.first_year_vat_cents
     OR NEW.first_year_gross_cents IS DISTINCT FROM OLD.first_year_gross_cents
     OR NEW.currency IS DISTINCT FROM OLD.currency
  THEN
    RAISE EXCEPTION 'commercial_quote_immutable_amounts'
      USING ERRCODE = '23514',
            MESSAGE = 'Los importes y el snapshot del presupuesto son inmutables fuera de borrador. Crea una revisión o duplica el presupuesto.';
  END IF;

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.ff_commercial_quotes_protect_immutable() IS
  '138: permite editar snapshot/importes solo si status=draft; resto inmutable.';
