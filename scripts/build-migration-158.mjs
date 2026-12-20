#!/usr/bin/env node
/**
 * Genera 158 y su DOWN a partir de los dumps de producción.
 * No aplica SQL. No toca bases de datos.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const backup = resolve(
  root,
  'docs/despliegue/consulta-ia-piloto-20261220/backup'
);

function loadDump(name) {
  const raw = readFileSync(resolve(backup, name), 'utf8');
  const start = raw.indexOf('CREATE OR REPLACE FUNCTION');
  if (start < 0) throw new Error(`No function in ${name}`);
  const body = raw.slice(start).trim();
  return (body.endsWith(';') ? body : body + ';') + '\n';
}

const CASE_PERSONALIZED = `'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'trial_personalized' THEN coalesce(
          v_settings.pharmacist_consult_enabled,
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          false
        )
        WHEN v_personalized THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,`;

const CASE_KIOSK = `'pharmacist_consult_enabled',
      CASE
        WHEN v_mode = 'trial_personalized' THEN coalesce(
          v_settings.pharmacist_consult_enabled,
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          false
        )
        WHEN v_mode = 'contracted' THEN coalesce(
          (v_ent.config->>'pharmacist_consult_enabled')::boolean,
          coalesce(v_settings.pharmacist_consult_enabled, false)
        )
        ELSE false
      END,`;

const CASE_REPLACEMENT_CUSTOMER = `'pharmacist_consult_enabled',
      public.ff_pharmacy_assistant_consults_enabled(v_res.out_pharmacy_id),`;

const CASE_REPLACEMENT_KIOSK_STATUS = `'pharmacist_consult_enabled',
      public.ff_pharmacy_assistant_consults_enabled(v_sess.out_pharmacy_id),`;

function replaceOnce(src, from, to, label) {
  if (!src.includes(from)) {
    throw new Error(`Pattern not found: ${label}`);
  }
  return src.replace(from, to);
}

function patchRuntime(sql, kind) {
  if (kind === 'customer') {
    return replaceOnce(sql, CASE_PERSONALIZED, CASE_REPLACEMENT_CUSTOMER, kind);
  }
  return replaceOnce(sql, CASE_KIOSK, CASE_REPLACEMENT_KIOSK_STATUS, kind);
}

function patchEntitlement(sql) {
  let out = sql;
  out = replaceOnce(
    out,
    `    IF p_pharmacist_consult_enabled IS NOT NULL
       AND coalesce(v_prev_config->>'mode', '') = 'contracted' THEN
      v_new_config := v_new_config || jsonb_build_object(
        'pharmacist_consult_enabled', p_pharmacist_consult_enabled
      );
    END IF;`,
    `    IF p_pharmacist_consult_enabled IS NOT NULL
       AND (
         coalesce(v_prev_config->>'mode', '') = 'contracted'
         OR public.ff_assistant_effective_mode_v1(
              p_pharmacy_id, v_prev_status, (
                SELECT pe.ends_at FROM public.pharmacy_entitlements pe
                WHERE pe.id = v_entitlement_id
              ), v_prev_config
            ) = 'trial_personalized'
       ) THEN
      v_new_config := v_new_config || jsonb_build_object(
        'pharmacist_consult_enabled', p_pharmacist_consult_enabled
      );
    END IF;`,
    'update_limits consult'
  );
  out = replaceOnce(
    out,
    `      pharmacist_consult_enabled = CASE
        WHEN coalesce((SELECT config->>'mode' FROM public.pharmacy_entitlements WHERE id = v_entitlement_id), '') = 'contracted'
          THEN p_pharmacist_consult_enabled
        ELSE false
      END,`,
    `      pharmacist_consult_enabled = CASE
        WHEN coalesce((SELECT config->>'mode' FROM public.pharmacy_entitlements WHERE id = v_entitlement_id), '') = 'contracted'
          OR public.ff_assistant_effective_mode_v1(
               p_pharmacy_id,
               (SELECT pe.status FROM public.pharmacy_entitlements pe WHERE pe.id = v_entitlement_id),
               (SELECT pe.ends_at FROM public.pharmacy_entitlements pe WHERE pe.id = v_entitlement_id),
               (SELECT pe.config FROM public.pharmacy_entitlements pe WHERE pe.id = v_entitlement_id)
             ) = 'trial_personalized'
          THEN p_pharmacist_consult_enabled
        ELSE false
      END,`,
    'settings sync consult'
  );
  out = replaceOnce(
    out,
    `  IF v_action = 'activate_demo' THEN
    UPDATE public.pharmacy_assistant_settings s
    SET pharmacist_consult_enabled = false, updated_by = v_uid, updated_at = v_now
    WHERE s.pharmacy_id = p_pharmacy_id;
  END IF;`,
    `  IF v_action = 'activate_demo' THEN
    IF public.ff_pharmacy_has_current_ai_personalized_trial_v1(p_pharmacy_id) THEN
      PERFORM public.ff_sync_pharmacy_assistant_consult_flag_v1(p_pharmacy_id, true);
    ELSE
      UPDATE public.pharmacy_assistant_settings s
      SET pharmacist_consult_enabled = false, updated_by = v_uid, updated_at = v_now
      WHERE s.pharmacy_id = p_pharmacy_id;
    END IF;
  END IF;`,
    'activate_demo consult'
  );
  return out;
}

function patchTrialActivate(sql) {
  return replaceOnce(
    sql,
    `  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,`,
    `  IF v_sku = 'ai_personalized' THEN
    PERFORM public.ff_sync_pharmacy_assistant_consult_flag_v1(p_pharmacy_id, true);
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'idempotent', false,`,
    'trial activate consult'
  );
}

const consultsEnabled = `CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_consults_enabled(
  p_pharmacy_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ent record;
  v_settings public.pharmacy_assistant_settings%ROWTYPE;
  v_mode text;
  v_flag boolean;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN false;
  END IF;

  IF NOT public.ff_pharmacy_has_module(p_pharmacy_id, 'assistant_ai') THEN
    RETURN false;
  END IF;

  SELECT pe.status, pe.ends_at, pe.config
  INTO v_ent
  FROM public.pharmacy_entitlements pe
  INNER JOIN public.modules m ON m.id = pe.module_id
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND m.key = 'assistant_ai'
  LIMIT 1;

  IF NOT FOUND OR v_ent.status NOT IN ('trial', 'active') THEN
    RETURN false;
  END IF;

  IF v_ent.ends_at IS NOT NULL AND v_ent.ends_at <= now() THEN
    RETURN false;
  END IF;

  v_mode := public.ff_assistant_effective_mode_v1(
    p_pharmacy_id, v_ent.status, v_ent.ends_at, v_ent.config
  );

  IF v_mode IS DISTINCT FROM 'contracted'
     AND v_mode IS DISTINCT FROM 'trial_personalized' THEN
    RETURN false;
  END IF;

  SELECT * INTO v_settings
  FROM public.pharmacy_assistant_settings s
  WHERE s.pharmacy_id = p_pharmacy_id;

  -- El entitlement es la fuente comercial. Settings es espejo: si el
  -- entitlement aún no trae la clave, se admite el espejo.
  v_flag := coalesce(
    (v_ent.config->>'pharmacist_consult_enabled')::boolean,
    coalesce(v_settings.pharmacist_consult_enabled, false)
  );

  RETURN v_flag IS TRUE;
END;
$$;
`;

const helpers = `
CREATE OR REPLACE FUNCTION public.ff_pharmacy_has_current_ai_personalized_trial_v1(
  p_pharmacy_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_commercial_trials t
    WHERE t.pharmacy_id = p_pharmacy_id
      AND t.trial_plan_sku = 'ai_personalized'
      AND t.status = ANY (ARRAY['active', 'extended'])
      AND (t.ends_at IS NULL OR t.ends_at > now())
  );
$$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_has_current_ai_personalized_trial_v1(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(
  p_pharmacy_id uuid,
  p_enabled boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_module_id uuid;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN;
  END IF;

  SELECT m.id INTO v_module_id
  FROM public.modules m
  WHERE m.key = 'assistant_ai'
  LIMIT 1;

  IF v_module_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.pharmacy_entitlements pe
  SET
    config = coalesce(pe.config, '{}'::jsonb) || jsonb_build_object(
      'pharmacist_consult_enabled', coalesce(p_enabled, false)
    ),
    updated_at = now()
  WHERE pe.pharmacy_id = p_pharmacy_id
    AND pe.module_id = v_module_id;

  INSERT INTO public.pharmacy_assistant_settings (pharmacy_id)
  VALUES (p_pharmacy_id)
  ON CONFLICT (pharmacy_id) DO NOTHING;

  UPDATE public.pharmacy_assistant_settings s
  SET
    pharmacist_consult_enabled = coalesce(p_enabled, false),
    updated_at = now()
  WHERE s.pharmacy_id = p_pharmacy_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ff_sync_pharmacy_assistant_consult_flag_v1(uuid, boolean) FROM PUBLIC;
`;

const guard = `CREATE OR REPLACE FUNCTION public.ff_pharmacy_assistant_settings_guard_commercial_()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.pharmacist_consult_enabled IS DISTINCT FROM false
       AND NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
      NEW.pharmacist_consult_enabled := false;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Guardar textos o personalizaciones no puede apagar ni encender el permiso.
    IF NEW.pharmacist_consult_enabled IS DISTINCT FROM OLD.pharmacist_consult_enabled
       AND NOT public.ff_has_platform_permission('platform.entitlements.manage') THEN
      NEW.pharmacist_consult_enabled := OLD.pharmacist_consult_enabled;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;
`;

const customerStatus = patchRuntime(
  loadDump('prod_ff_customer_assistant_runtime_status_v1.sql'),
  'customer'
);
const customerBegin = patchRuntime(
  loadDump('prod_ff_customer_assistant_begin_turn_v1.sql'),
  'customer'
);
const kioskStatus = patchRuntime(
  loadDump('prod_ff_kiosk_assistant_runtime_status_v1.sql'),
  'kiosk'
);
const kioskBegin = patchRuntime(
  loadDump('prod_ff_kiosk_assistant_begin_turn_v1.sql'),
  'kiosk'
);
const entitlement = patchEntitlement(
  loadDump('prod_ff_set_pharmacy_assistant_entitlement_v1.sql')
);
const trialActivate = patchTrialActivate(
  loadDump('prod_ff_commercial_trial_activate_v1.sql')
);

const up = `-- =============================================================================
-- 158_assistant_pharmacist_consult_ai_plan_v1.sql
-- Consulta al farmacéutico en plan IA y piloto ai_personalized.
-- Independiente de 156 (cartera) y 157 (historial de catálogo).
-- No habilita el permiso en farmacias demo, genéricas ni contratos sin permiso.
-- Aurelia queda excluida de cualquier escritura de datos.
-- =============================================================================

${helpers}

${consultsEnabled}

COMMENT ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid) IS
  'INTERNO: True si hay contrato activo o piloto ai_personalized vigente y el permiso de consulta está activo.';

REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid)
  TO service_role;

${guard}

${customerStatus}
${customerBegin}
${kioskStatus}
${kioskBegin}
${entitlement}
${trialActivate}

-- Respaldo reversible de las filas que esta migración puede modificar.
CREATE TABLE IF NOT EXISTS public._ff_158_consult_backup (
  pharmacy_id uuid PRIMARY KEY,
  entitlement_config jsonb,
  settings_consult boolean,
  backed_up_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public._ff_158_consult_backup FROM PUBLIC, anon, authenticated;

INSERT INTO public._ff_158_consult_backup (pharmacy_id, entitlement_config, settings_consult)
SELECT
  t.pharmacy_id,
  pe.config,
  s.pharmacist_consult_enabled
FROM public.pharmacy_commercial_trials t
INNER JOIN public.modules m ON m.key = 'assistant_ai'
LEFT JOIN public.pharmacy_entitlements pe
  ON pe.pharmacy_id = t.pharmacy_id AND pe.module_id = m.id
LEFT JOIN public.pharmacy_assistant_settings s
  ON s.pharmacy_id = t.pharmacy_id
WHERE t.trial_plan_sku = 'ai_personalized'
  AND t.status = ANY (ARRAY['active', 'extended'])
  AND (t.ends_at IS NULL OR t.ends_at > now())
  AND t.pharmacy_id NOT IN (
    '82b2bfde-f7e2-4ae8-9ee0-6b11df24400e'::uuid,
    '16f7daa3-be3b-4572-a9a2-c480d8f896fe'::uuid
  )
ON CONFLICT (pharmacy_id) DO NOTHING;

-- Solo pilotos ai_personalized vigentes, nunca de forma indiscriminada.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT pharmacy_id FROM public._ff_158_consult_backup
  LOOP
    PERFORM public.ff_sync_pharmacy_assistant_consult_flag_v1(r.pharmacy_id, true);
  END LOOP;
END $$;
`;

const down = `-- DOWN 158: restaura funciones y flags respaldados. No borra historial de consultas.
${loadDump('prod_ff_pharmacy_assistant_consults_enabled.sql')}
REVOKE ALL ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_assistant_consults_enabled(uuid)
  TO service_role;

${loadDump('prod_ff_pharmacy_assistant_settings_guard_commercial_.sql')}
${loadDump('prod_ff_customer_assistant_runtime_status_v1.sql')}
${loadDump('prod_ff_customer_assistant_begin_turn_v1.sql')}
${loadDump('prod_ff_kiosk_assistant_runtime_status_v1.sql')}
${loadDump('prod_ff_kiosk_assistant_begin_turn_v1.sql')}
${loadDump('prod_ff_set_pharmacy_assistant_entitlement_v1.sql')}
${loadDump('prod_ff_commercial_trial_activate_v1.sql')}

DO $$
DECLARE
  r record;
  v_module_id uuid;
BEGIN
  SELECT m.id INTO v_module_id FROM public.modules m WHERE m.key = 'assistant_ai' LIMIT 1;
  FOR r IN SELECT * FROM public._ff_158_consult_backup LOOP
    IF v_module_id IS NOT NULL AND r.entitlement_config IS NOT NULL THEN
      UPDATE public.pharmacy_entitlements pe
      SET config = r.entitlement_config, updated_at = now()
      WHERE pe.pharmacy_id = r.pharmacy_id AND pe.module_id = v_module_id;
    END IF;
    IF r.settings_consult IS NOT NULL THEN
      UPDATE public.pharmacy_assistant_settings s
      SET pharmacist_consult_enabled = r.settings_consult, updated_at = now()
      WHERE s.pharmacy_id = r.pharmacy_id;
    END IF;
  END LOOP;
END $$;

DROP TABLE IF EXISTS public._ff_158_consult_backup;
DROP FUNCTION IF EXISTS public.ff_sync_pharmacy_assistant_consult_flag_v1(uuid, boolean);
DROP FUNCTION IF EXISTS public.ff_pharmacy_has_current_ai_personalized_trial_v1(uuid);
`;

writeFileSync(
  resolve(root, 'supabase/migrations/158_assistant_pharmacist_consult_ai_plan_v1.sql'),
  up
);
writeFileSync(
  resolve(
    root,
    'docs/despliegue/consulta-ia-piloto-20261220/158_DOWN.sql'
  ),
  down
);
console.log('Wrote 158 UP and DOWN');
