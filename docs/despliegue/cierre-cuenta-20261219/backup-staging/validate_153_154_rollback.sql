-- Validación STAGING 153/154. Todo en transacciones con ROLLBACK.
-- No deja cambios de perfil, direcciones, piloto ni consumo.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- 153: permisos de perfil y aislamiento de direcciones
-- ---------------------------------------------------------------------------
BEGIN;

CREATE TEMP TABLE _ids AS
SELECT
  (SELECT id FROM public.profiles WHERE account_kind = 'customer' ORDER BY created_at LIMIT 1) AS customer_a,
  (SELECT id FROM public.profiles WHERE account_kind = 'customer' ORDER BY created_at OFFSET 1 LIMIT 1) AS customer_b;

INSERT INTO public.customer_addresses (
  profile_id, label, line1, postal_code, city, country_code, is_default
)
SELECT customer_a, 'QA-A', 'Calle A 1', '28001', 'Madrid', 'ES', true FROM _ids
UNION ALL
SELECT customer_b, 'QA-B', 'Calle B 2', '28002', 'Madrid', 'ES', true FROM _ids;

DO $$
DECLARE
  a uuid;
  b uuid;
  n integer;
  addr_b uuid;
BEGIN
  SELECT customer_a, customer_b INTO a, b FROM _ids;
  SELECT id INTO addr_b FROM public.customer_addresses WHERE profile_id = b AND label = 'QA-B';

  PERFORM set_config('request.jwt.claim.sub', a::text, true);
  PERFORM set_config('role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  UPDATE public.profiles
     SET first_name = 'NombreQA', last_name = 'ClienteQA', full_name = 'NombreQA ClienteQA', phone = '600000001'
   WHERE id = a;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL own profile update rows=%', n;
  END IF;

  UPDATE public.profiles SET first_name = 'Hack' WHERE id = b;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL other profile update rows=%', n;
  END IF;

  BEGIN
    UPDATE public.profiles SET email = 'hack@example.com' WHERE id = a;
    RAISE EXCEPTION 'FAIL email update should be denied';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    UPDATE public.profiles SET account_kind = 'staff' WHERE id = a;
    RAISE EXCEPTION 'FAIL account_kind update should be denied';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    UPDATE public.profiles SET is_active = false WHERE id = a;
    RAISE EXCEPTION 'FAIL is_active update should be denied';
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    UPDATE public.profiles SET last_pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b' WHERE id = a;
    RAISE EXCEPTION 'FAIL customer last_pharmacy_id without membership should fail';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%FAIL customer last_pharmacy_id%' THEN
        RAISE;
      END IF;
  END;

  SELECT count(*) INTO n FROM public.customer_addresses;
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL address select isolation count=%', n;
  END IF;

  UPDATE public.customer_addresses SET line1 = 'Hack B' WHERE id = addr_b;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL other address update rows=%', n;
  END IF;

  DELETE FROM public.customer_addresses WHERE id = addr_b;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN
    RAISE EXCEPTION 'FAIL other address delete rows=%', n;
  END IF;

  UPDATE public.customer_addresses SET line1 = 'Calle A 1 editada' WHERE profile_id = a;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN
    RAISE EXCEPTION 'FAIL own address update rows=%', n;
  END IF;

  RESET ROLE;
  RAISE NOTICE 'PASS 153 profile and address isolation';
END $$;

ROLLBACK;

-- ---------------------------------------------------------------------------
-- 154: piloto vencido/cancelado no vuelve a demo ni consume
-- ---------------------------------------------------------------------------
BEGIN;

DO $$
DECLARE
  v_status jsonb;
  v_begin jsonb;
  v_usage integer;
  v_mode text;
  v_exhausted boolean;
  v_fase7 uuid;
BEGIN
  SELECT coalesce(sum(request_count),0) INTO v_usage
  FROM public.pharmacy_assistant_usage_monthly
  WHERE pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b';

  UPDATE public.pharmacy_commercial_trials
     SET ends_at = now() - interval '1 hour'
   WHERE pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b'
     AND trial_plan_sku = 'ai_personalized';

  v_status := public.ff_customer_assistant_runtime_status_v1('9txnacl2rutvj092');
  IF v_status->>'status' IS DISTINCT FROM 'trial_expired' THEN
    RAISE EXCEPTION 'FAIL expired personalized runtime=%', v_status;
  END IF;

  v_begin := public.ff_customer_assistant_begin_turn_v1('9txnacl2rutvj092', 'customer_portal');
  IF v_begin->>'status' IS DISTINCT FROM 'trial_expired' THEN
    RAISE EXCEPTION 'FAIL expired personalized begin_turn=%', v_begin;
  END IF;

  IF (SELECT coalesce(sum(request_count),0) FROM public.pharmacy_assistant_usage_monthly WHERE pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b') <> v_usage THEN
    RAISE EXCEPTION 'FAIL expired personalized consumed quota';
  END IF;

  UPDATE public.pharmacy_commercial_trials
     SET ends_at = '2027-01-18 08:13:19.451879+00', status = 'cancelled'
   WHERE pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b'
     AND trial_plan_sku = 'ai_personalized';

  v_status := public.ff_customer_assistant_runtime_status_v1('9txnacl2rutvj092');
  IF v_status->>'status' IS DISTINCT FROM 'trial_expired' THEN
    RAISE EXCEPTION 'FAIL cancelled personalized runtime=%', v_status;
  END IF;

  SELECT id INTO v_fase7 FROM public.pharmacies WHERE name = 'TEST Fase7 QR Requests 20261021';
  v_exhausted := public.ff_assistant_personalized_trial_exhausted_v1(
    v_fase7, 'active', '{"mode":"contracted"}'::jsonb
  );
  IF v_exhausted THEN
    RAISE EXCEPTION 'FAIL contracted entitlement treated as exhausted';
  END IF;
  v_mode := public.ff_assistant_effective_mode_v1(
    v_fase7, 'active', NULL, '{"mode":"contracted"}'::jsonb
  );
  IF v_mode IS DISTINCT FROM 'contracted' THEN
    RAISE EXCEPTION 'FAIL contracted mode=%', v_mode;
  END IF;

  RAISE NOTICE 'PASS 154 expiry cancel contracted';
END $$;

ROLLBACK;

-- Restore check
SELECT public.ff_customer_assistant_runtime_status_v1('9txnacl2rutvj092')->>'status' AS lumea_status,
       public.ff_customer_assistant_runtime_status_v1('9txnacl2rutvj092')->>'mode' AS lumea_mode;
SELECT status, ends_at FROM public.pharmacy_commercial_trials
 WHERE pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b' AND trial_plan_sku = 'ai_personalized';
SELECT coalesce(sum(request_count),0) AS lumea_usage
  FROM public.pharmacy_assistant_usage_monthly
 WHERE pharmacy_id = '3ce51e5a-bb85-4782-a279-f46a1dc5256b';
SELECT count(*) AS address_rows FROM public.customer_addresses;
SELECT first_name FROM public.profiles WHERE account_kind = 'customer' AND first_name = 'NombreQA';
