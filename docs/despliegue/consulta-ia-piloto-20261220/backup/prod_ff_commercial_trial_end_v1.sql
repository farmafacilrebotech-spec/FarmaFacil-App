[prod-psql] OK: target=production ref=gsnohwsvjxpjfcsstnfd
CREATE OR REPLACE FUNCTION public.ff_commercial_trial_end_v1(p_pharmacy_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_trial public.pharmacy_commercial_trials%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.ff_has_platform_permission('platform.commercial_trials.manage') THEN
    RAISE EXCEPTION 'forbidden_commercial_trials' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_trial
  FROM public.pharmacy_commercial_trials t
  WHERE t.pharmacy_id = p_pharmacy_id
    AND t.status = ANY (ARRAY['active', 'extended'])
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commercial_trial_not_running' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.pharmacy_commercial_trials
  SET status = 'ended', ended_at = v_now, updated_by = v_uid
  WHERE id = v_trial.id
  RETURNING * INTO v_trial;

  IF v_trial.subscription_id IS NOT NULL THEN
    UPDATE public.subscriptions
    SET status = 'expired', updated_by = v_uid
    WHERE id = v_trial.subscription_id AND status = 'trialing';
  END IF;

  PERFORM public.ff_write_audit_log(
    'commercial.trial.end', p_pharmacy_id, 'pharmacy_commercial_trial',
    v_trial.id::text,
    jsonb_build_object('reason', NULLIF(btrim(coalesce(p_reason, '')), '')),
    NULL, NULL
  );

  RETURN jsonb_build_object('status', 'ok', 'trial_id', v_trial.id, 'trial_status', 'ended');
END;
$function$

