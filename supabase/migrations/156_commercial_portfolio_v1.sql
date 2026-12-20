-- =============================================================================
-- 156_commercial_portfolio_v1.sql
-- Cartera comercial separada de las farmacias operativas.
-- No crea tenants, trials, memberships ni entitlements.
-- Número libre tras la punta de STAGING (155). No reutiliza 107–155.
-- =============================================================================

INSERT INTO public.platform_permissions (key, module_key, description)
VALUES (
  'platform.commercial_portfolio.manage',
  'commercial',
  'Gestionar la cartera comercial: oportunidades, contactos, consentimiento e historial'
)
ON CONFLICT (key) DO UPDATE
SET
  module_key = EXCLUDED.module_key,
  description = EXCLUDED.description;

INSERT INTO public.platform_role_permissions (platform_role_id, platform_permission_id)
SELECT r.id, p.id
FROM public.platform_roles r
CROSS JOIN public.platform_permissions p
WHERE r.key = 'PLATFORM_SUPERADMIN'
  AND p.key = 'platform.commercial_portfolio.manage'
ON CONFLICT DO NOTHING;

CREATE TABLE public.commercial_portfolio_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL,
  legal_name text,
  tax_id text,
  city text,
  province text,
  stage text NOT NULL DEFAULT 'prospect',
  source text NOT NULL DEFAULT 'manual',
  owner_profile_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  pharmacy_id uuid REFERENCES public.pharmacies (id) ON DELETE SET NULL,
  notes text,
  next_action_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT commercial_portfolio_accounts_stage_chk
    CHECK (stage IN (
      'prospect', 'contacted', 'demo', 'proposal',
      'negotiation', 'won', 'lost', 'on_hold'
    )),
  CONSTRAINT commercial_portfolio_accounts_name_chk
    CHECK (char_length(btrim(display_name)) > 0)
);

CREATE UNIQUE INDEX commercial_portfolio_accounts_tax_id_uidx
  ON public.commercial_portfolio_accounts (tax_id)
  WHERE tax_id IS NOT NULL AND archived_at IS NULL;

CREATE UNIQUE INDEX commercial_portfolio_accounts_pharmacy_uidx
  ON public.commercial_portfolio_accounts (pharmacy_id)
  WHERE pharmacy_id IS NOT NULL;

CREATE INDEX commercial_portfolio_accounts_stage_idx
  ON public.commercial_portfolio_accounts (stage)
  WHERE archived_at IS NULL;

CREATE TABLE public.commercial_portfolio_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  full_name text NOT NULL,
  role_label text,
  email text,
  phone text,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT commercial_portfolio_contacts_name_chk
    CHECK (char_length(btrim(full_name)) > 0)
);

CREATE UNIQUE INDEX commercial_portfolio_contacts_account_email_uidx
  ON public.commercial_portfolio_contacts (account_id, lower(email))
  WHERE email IS NOT NULL AND archived_at IS NULL;

CREATE TABLE public.commercial_portfolio_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_contacts (id) ON DELETE RESTRICT,
  channel text NOT NULL,
  basis text NOT NULL,
  granted boolean NOT NULL,
  granted_at timestamptz,
  revoked_at timestamptz,
  evidence text,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commercial_portfolio_consents_channel_chk
    CHECK (channel IN ('email', 'privacy')),
  CONSTRAINT commercial_portfolio_consents_basis_chk
    CHECK (basis IN ('consent', 'request'))
);

CREATE INDEX commercial_portfolio_consents_contact_idx
  ON public.commercial_portfolio_consents (contact_id, created_at DESC);

CREATE TABLE public.commercial_portfolio_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  contact_id uuid
    REFERENCES public.commercial_portfolio_contacts (id) ON DELETE SET NULL,
  formulario text NOT NULL,
  source text NOT NULL,
  interest text,
  interest_label text,
  message text,
  pharmacy_info text,
  user_type text,
  origin text,
  medium text,
  campaign text,
  piece text,
  privacy_accepted boolean NOT NULL DEFAULT false,
  promotional_consent boolean NOT NULL DEFAULT false,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commercial_portfolio_requests_form_chk
    CHECK (formulario IN ('contacto', 'comercial', 'manual'))
);

CREATE UNIQUE INDEX commercial_portfolio_requests_idempotency_uidx
  ON public.commercial_portfolio_requests (
    lower(coalesce(payload->>'email', '')),
    submitted_at,
    md5(coalesce(payload->>'mensaje', ''))
  );

CREATE TABLE public.commercial_portfolio_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL
    REFERENCES public.commercial_portfolio_accounts (id) ON DELETE RESTRICT,
  kind text NOT NULL,
  summary text NOT NULL,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commercial_portfolio_events_kind_chk
    CHECK (kind IN (
      'request', 'note', 'stage', 'contact', 'consent', 'created'
    ))
);

CREATE INDEX commercial_portfolio_events_account_idx
  ON public.commercial_portfolio_events (account_id, created_at DESC);

ALTER TABLE public.commercial_portfolio_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commercial_portfolio_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY commercial_portfolio_accounts_manage
  ON public.commercial_portfolio_accounts
  FOR ALL TO authenticated
  USING (public.ff_has_platform_permission('platform.commercial_portfolio.manage'))
  WITH CHECK (public.ff_has_platform_permission('platform.commercial_portfolio.manage'));

CREATE POLICY commercial_portfolio_contacts_manage
  ON public.commercial_portfolio_contacts
  FOR ALL TO authenticated
  USING (public.ff_has_platform_permission('platform.commercial_portfolio.manage'))
  WITH CHECK (public.ff_has_platform_permission('platform.commercial_portfolio.manage'));

CREATE POLICY commercial_portfolio_consents_manage
  ON public.commercial_portfolio_consents
  FOR ALL TO authenticated
  USING (public.ff_has_platform_permission('platform.commercial_portfolio.manage'))
  WITH CHECK (public.ff_has_platform_permission('platform.commercial_portfolio.manage'));

CREATE POLICY commercial_portfolio_requests_manage
  ON public.commercial_portfolio_requests
  FOR ALL TO authenticated
  USING (public.ff_has_platform_permission('platform.commercial_portfolio.manage'))
  WITH CHECK (public.ff_has_platform_permission('platform.commercial_portfolio.manage'));

CREATE POLICY commercial_portfolio_events_manage
  ON public.commercial_portfolio_events
  FOR ALL TO authenticated
  USING (public.ff_has_platform_permission('platform.commercial_portfolio.manage'))
  WITH CHECK (public.ff_has_platform_permission('platform.commercial_portfolio.manage'));

GRANT SELECT, INSERT, UPDATE ON public.commercial_portfolio_accounts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.commercial_portfolio_contacts TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.commercial_portfolio_consents TO authenticated;
GRANT SELECT, INSERT ON public.commercial_portfolio_requests TO authenticated;
GRANT SELECT, INSERT ON public.commercial_portfolio_events TO authenticated;

CREATE OR REPLACE FUNCTION public.ff_portfolio_norm_email(p_email text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT nullif(lower(btrim(coalesce(p_email, ''))), '');
$$;

CREATE OR REPLACE FUNCTION public.ff_portfolio_norm_tax_id(p_tax_id text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT nullif(upper(regexp_replace(coalesce(p_tax_id, ''), '\s+', '', 'g')), '');
$$;

CREATE OR REPLACE FUNCTION public.ff_portfolio_ingest_public_request(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_name text;
  v_pharmacy text;
  v_phone text;
  v_tax text;
  v_message text;
  v_form text;
  v_source text;
  v_submitted timestamptz;
  v_account uuid;
  v_contact uuid;
  v_request uuid;
  v_existing uuid;
  v_email_accounts integer;
  v_created_account boolean := false;
  v_created_contact boolean := false;
  v_privacy boolean;
  v_promo boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT public.ff_has_platform_permission('platform.commercial_portfolio.manage') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  v_email := public.ff_portfolio_norm_email(p_payload->>'email');
  v_name := nullif(btrim(coalesce(p_payload->>'nombre', '')), '');
  v_pharmacy := nullif(btrim(coalesce(p_payload->>'farmacia', '')), '');
  v_phone := nullif(btrim(coalesce(p_payload->>'telefono', '')), '');
  v_tax := public.ff_portfolio_norm_tax_id(p_payload->>'taxId');
  v_message := nullif(btrim(coalesce(p_payload->>'mensaje', '')), '');
  v_form := coalesce(nullif(btrim(p_payload->>'formulario'), ''), 'contacto');
  v_source := coalesce(nullif(btrim(p_payload->>'source'), ''), 'contacto');
  v_privacy := coalesce((p_payload->>'aceptaInformacion')::boolean, false)
    OR coalesce((p_payload->>'aceptarRGPD')::boolean, false)
    OR v_form = 'contacto';
  -- El formulario de contacto no pregunta comunicaciones promocionales.
  v_promo := v_form <> 'contacto'
    AND coalesce((p_payload->>'consentimientoPromocional')::boolean, false);

  IF v_email IS NULL OR v_name IS NULL THEN
    RAISE EXCEPTION 'missing_identity' USING ERRCODE = '22023';
  END IF;
  IF v_form NOT IN ('contacto', 'comercial', 'manual') THEN
    v_form := 'contacto';
  END IF;

  BEGIN
    v_submitted := coalesce((p_payload->>'submittedAt')::timestamptz, now());
  EXCEPTION WHEN others THEN
    v_submitted := now();
  END;

  SELECT r.id INTO v_existing
  FROM public.commercial_portfolio_requests r
  WHERE lower(coalesce(r.payload->>'email', '')) = v_email
    AND r.submitted_at = v_submitted
    AND md5(coalesce(r.payload->>'mensaje', '')) = md5(coalesce(p_payload->>'mensaje', ''))
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    SELECT r.account_id, r.contact_id INTO v_account, v_contact
    FROM public.commercial_portfolio_requests r
    WHERE r.id = v_existing;
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate_request', true,
      'account_id', v_account,
      'contact_id', v_contact,
      'request_id', v_existing,
      'created_account', false,
      'created_contact', false
    );
  END IF;

  IF v_tax IS NOT NULL THEN
    SELECT a.id INTO v_account
    FROM public.commercial_portfolio_accounts a
    WHERE a.tax_id = v_tax AND a.archived_at IS NULL
    LIMIT 1;
  END IF;

  IF v_account IS NULL AND v_pharmacy IS NOT NULL THEN
    SELECT a.id INTO v_account
    FROM public.commercial_portfolio_accounts a
    JOIN public.commercial_portfolio_contacts c ON c.account_id = a.id
    WHERE a.archived_at IS NULL
      AND c.archived_at IS NULL
      AND lower(a.display_name) = lower(v_pharmacy)
      AND public.ff_portfolio_norm_email(c.email) = v_email
    LIMIT 1;
  END IF;

  IF v_account IS NULL AND v_pharmacy IS NULL THEN
    SELECT count(DISTINCT c.account_id) INTO v_email_accounts
    FROM public.commercial_portfolio_contacts c
    JOIN public.commercial_portfolio_accounts a ON a.id = c.account_id
    WHERE c.archived_at IS NULL
      AND a.archived_at IS NULL
      AND public.ff_portfolio_norm_email(c.email) = v_email;
    IF v_email_accounts = 1 THEN
      SELECT c.account_id INTO v_account
      FROM public.commercial_portfolio_contacts c
      JOIN public.commercial_portfolio_accounts a ON a.id = c.account_id
      WHERE c.archived_at IS NULL
        AND a.archived_at IS NULL
        AND public.ff_portfolio_norm_email(c.email) = v_email
      LIMIT 1;
    END IF;
  END IF;

  IF v_account IS NULL THEN
    INSERT INTO public.commercial_portfolio_accounts (
      display_name, tax_id, stage, source, notes
    ) VALUES (
      coalesce(v_pharmacy, v_name),
      v_tax,
      'prospect',
      v_source,
      NULL
    )
    RETURNING id INTO v_account;
    v_created_account := true;

    INSERT INTO public.commercial_portfolio_events (account_id, kind, summary)
    VALUES (
      v_account,
      'created',
      'Oportunidad abierta desde ' || v_source || '. No se ha creado una farmacia operativa.'
    );
  END IF;

  SELECT c.id INTO v_contact
  FROM public.commercial_portfolio_contacts c
  WHERE c.account_id = v_account
    AND c.archived_at IS NULL
    AND public.ff_portfolio_norm_email(c.email) = v_email
  LIMIT 1;

  IF v_contact IS NULL THEN
    INSERT INTO public.commercial_portfolio_contacts (
      account_id, full_name, email, phone, is_primary
    ) VALUES (
      v_account,
      v_name,
      v_email,
      v_phone,
      NOT EXISTS (
        SELECT 1 FROM public.commercial_portfolio_contacts c
        WHERE c.account_id = v_account AND c.archived_at IS NULL AND c.is_primary
      )
    )
    RETURNING id INTO v_contact;
    v_created_contact := true;
  ELSE
    UPDATE public.commercial_portfolio_contacts
    SET
      phone = coalesce(v_phone, phone),
      full_name = CASE WHEN btrim(full_name) = '' THEN v_name ELSE full_name END,
      updated_at = now()
    WHERE id = v_contact;
  END IF;

  INSERT INTO public.commercial_portfolio_consents (
    contact_id, channel, basis, granted, granted_at, evidence, source
  ) VALUES (
    v_contact,
    'privacy',
    'request',
    v_privacy,
    CASE WHEN v_privacy THEN v_submitted ELSE NULL END,
    'Aceptación de tratamiento para responder la solicitud. No autoriza comunicaciones promocionales.',
    v_source
  );

  INSERT INTO public.commercial_portfolio_consents (
    contact_id, channel, basis, granted, granted_at, revoked_at, evidence, source
  ) VALUES (
    v_contact,
    'email',
    'consent',
    v_promo,
    CASE WHEN v_promo THEN v_submitted ELSE NULL END,
    CASE WHEN v_promo THEN NULL ELSE v_submitted END,
    CASE
      WHEN v_promo THEN 'Consentimiento promocional marcado en el formulario.'
      ELSE 'Sin consentimiento promocional. El formulario de contacto no lo solicita.'
    END,
    v_source
  );

  INSERT INTO public.commercial_portfolio_requests (
    account_id, contact_id, formulario, source, interest, interest_label,
    message, pharmacy_info, user_type, origin, medium, campaign, piece,
    privacy_accepted, promotional_consent, submitted_at, payload
  ) VALUES (
    v_account,
    v_contact,
    v_form,
    v_source,
    nullif(p_payload->>'interes', ''),
    nullif(p_payload->>'interesEtiqueta', ''),
    v_message,
    nullif(p_payload->>'infoFarmacia', ''),
    nullif(p_payload->>'tipoUsuario', ''),
    nullif(p_payload->>'origen', ''),
    nullif(p_payload->>'medio', ''),
    nullif(p_payload->>'campana', ''),
    nullif(p_payload->>'pieza', ''),
    v_privacy,
    v_promo,
    v_submitted,
    p_payload
  )
  RETURNING id INTO v_request;

  INSERT INTO public.commercial_portfolio_events (account_id, kind, summary)
  VALUES (
    v_account,
    'request',
    'Solicitud ' || v_form || ' recibida desde ' || v_source || '.'
  );

  UPDATE public.commercial_portfolio_accounts
  SET updated_at = now()
  WHERE id = v_account;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate_request', false,
    'account_id', v_account,
    'contact_id', v_contact,
    'request_id', v_request,
    'created_account', v_created_account,
    'created_contact', v_created_contact
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ff_portfolio_ingest_public_request(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_portfolio_ingest_public_request(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ff_portfolio_ingest_public_request(jsonb) TO service_role;

COMMENT ON TABLE public.commercial_portfolio_accounts IS
  'Oportunidades comerciales. No son farmacias operativas. pharmacy_id solo se rellena en una conversión explícita posterior.';
