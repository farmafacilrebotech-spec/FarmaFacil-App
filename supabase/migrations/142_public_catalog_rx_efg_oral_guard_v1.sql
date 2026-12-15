-- 142_public_catalog_rx_efg_oral_guard_v1.sql
-- STAGING: refuerza heurística Rx del catálogo público (sin Maestro/CIMA).
-- Amplía ff_public_catalog_name_looks_like_rx_v1 para EFG y sólidos orales
-- «N mg + comprimidos/cápsulas» (caso Aurelia ALOCARE EFG).
-- No borra productos ni toca classification_status en masa.

CREATE OR REPLACE FUNCTION public.ff_public_catalog_name_looks_like_rx_v1(p_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT
    COALESCE(btrim(p_name), '') <> ''
    AND (
      p_name ~* 'fus.dic|mupirocina|amoxicilina|azitromicina|claritromicina|ciprofloxacino|levofloxacino|clindamicina|eritromicina|gentamicina|neomicina|bacitracina|metronidazol|prednisona|prednicarbato|betametasona|clobetasol|hidrocortisona\s+\d'
      OR p_name ~* '\y(ibuprofeno|paracetamol|naproxeno|diclofenaco|ketoprofeno|dexketoprofeno|metamizol|omeprazol)\s+\d'
      OR p_name ~* '\yEFG\y'
      OR (
        p_name ~* '\y\d+([.,]\d+)?\s*(mg|mcg|µg|ui)\s*/\s*(g|ml)\y'
        AND p_name ~* '\y(crema|pomada|gel|colirio|jarabe|suspensi.n|comprimidos?|c.psulas?|inyectable|soluci.n|gotas)\y'
      )
      OR (
        p_name ~* '\y\d+([.,]\d+)?\s*mg\y'
        AND p_name ~* '\y(comprimidos?|c.psulas?|bucodispersables?)\y'
      )
    );
$function$;

COMMENT ON FUNCTION public.ff_public_catalog_name_looks_like_rx_v1(text) IS
  '142: heurística Rx pública — principios, EFG, mg/g+forma, y sólidos orales mg+comprimidos/cápsulas.';

-- Reafirma eligible (misma lógica; depende de looks_like_rx).
CREATE OR REPLACE FUNCTION public.ff_public_catalog_product_eligible_v1(
  p_name text,
  p_category text,
  p_classification_status text
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_status text := lower(btrim(COALESCE(p_classification_status, '')));
  v_cat text := btrim(COALESCE(p_category, ''));
  v_cat_pending boolean;
BEGIN
  v_cat_pending := v_cat ~* '^(pendiente|pending|sin clasificar|sin categor.a)';

  IF v_status = 'excluded_medicine' THEN
    RETURN false;
  END IF;

  IF v_status = 'pending_classification' AND (v_cat = '' OR v_cat_pending) THEN
    RETURN false;
  END IF;

  IF v_cat <> '' AND v_cat_pending THEN
    RETURN false;
  END IF;

  IF public.ff_public_catalog_name_looks_like_rx_v1(p_name) THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$function$;

COMMENT ON FUNCTION public.ff_public_catalog_product_eligible_v1(text, text, text) IS
  '126/142: elegibilidad catálogo público QR/kiosko/asistente (sin CIMA).';
