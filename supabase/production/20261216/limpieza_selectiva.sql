-- Limpieza selectiva de producción. No es una migración y no forma parte
-- de supabase/migrations. No toca STAGING.
--
-- Borra solo las farmacias y las cuentas listadas abajo, con sus pedidos,
-- productos propios, consultas, presupuestos, contratos, pruebas, plazas
-- reservadas y vinculaciones de kiosko. Libera la plaza promocional de esas
-- farmacias. Conserva SuperAdmin, catálogo genérico, proveedores, categorías,
-- tarifas, plantillas, configuración e inventario físico de kioskos.
--
-- Sin ff_apply=APLICAR la transacción termina en ROLLBACK.
--
--   node supabase/diagnostics/pre_074_20261108T211816Z/prod-psql-once.mjs \
--     -v ff_confirm=CONFIRMO-gsnohwsvjxpjfcsstnfd-LIMPIEZA-SELECTIVA \
--     -v ff_ticket=TICKET-DE-PILAR \
--     -v ff_apply=APLICAR \
--     -f supabase/production/20261216/limpieza_selectiva.sql
--
-- Recuperación: restaurar el dump posterior al despliegue del 16/12/2026.

\set ON_ERROR_STOP on

\if :{?ff_confirm}
\else
\echo 'Falta ff_confirm.'
\quit 1
\endif

\if :{?ff_ticket}
\else
\echo 'Falta ff_ticket.'
\quit 1
\endif

SELECT 1/0
WHERE :'ff_confirm' IS DISTINCT FROM 'CONFIRMO-gsnohwsvjxpjfcsstnfd-LIMPIEZA-SELECTIVA'
   OR length(:'ff_ticket') < 8;

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TEMP TABLE ff_cleanup_pharmacy (id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO ff_cleanup_pharmacy (id) VALUES
  ('92dbe632-f82a-4c55-a737-3c77f105254e'),
  ('123a479c-e9de-4011-8768-27df82cdbbb3'),
  ('2d01fcb1-be04-4079-ba96-ab98e91eae5d');

CREATE TEMP TABLE ff_cleanup_account (email text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO ff_cleanup_account (email) VALUES
  ('pruebas@farmafacil.solutions'),
  ('admin@farmafacil.solutions'),
  ('bononatpr@gmail.com'),
  ('catalog.admin.074-prod-smoke@farmafacil.test'),
  ('catalog.owner.074-prod-smoke@farmafacil.test'),
  ('catalog.pharmacist.074-prod-smoke@farmafacil.test'),
  ('catalog.staff.074-prod-smoke@farmafacil.test'),
  ('pilar.reyesbononat@gmail.com'),
  ('contacto@farmafacil.solutions'),
  ('rebotech.solutions@gmail.com'),
  ('rgdp@farmafacil.solutions'),
  ('admin@farmafacilsolutions.es'),
  ('admin@rebotech.solutions.es'),
  ('encuestas@farmafacil.solutions'),
  ('catalog.outsider.074-prod-smoke@farmafacil.test');

CREATE TEMP TABLE ff_keep (
  master int,
  categories int,
  suppliers int,
  tariffs int,
  templates int,
  assets int,
  superadmins int
) ON COMMIT DROP;
INSERT INTO ff_keep
SELECT
  (SELECT count(*) FROM public.ff_master_catalog_products),
  (SELECT count(*) FROM public.ff_catalog_categories),
  (SELECT count(*) FROM public.platform_suppliers),
  (SELECT count(*) FROM public.commercial_tariff_versions),
  (SELECT count(*) FROM public.email_templates),
  (SELECT count(*) FROM public.kiosk_assets),
  (SELECT count(*)
     FROM public.profiles p
     JOIN public.platform_user_roles pur ON pur.profile_id = p.id
     JOIN public.platform_roles pr ON pr.id = pur.platform_role_id
    WHERE pr.key = 'PLATFORM_SUPERADMIN');

DO $ff_guard$
DECLARE
  v_server text := host(inet_server_addr());
  v_env text := lower(COALESCE(current_setting('app.ff_environment', true), ''));
BEGIN
  IF v_server IS DISTINCT FROM '2a05:d018:14ec:b500:62c:c9b9:c405:598f' THEN
    RAISE EXCEPTION 'servidor distinto de produccion: %', v_server;
  END IF;
  IF v_server = '2a05:d018:5b7:f200:39f5:c763:4010:75d8' OR v_env = 'staging' THEN
    RAISE EXCEPTION 'destino STAGING rechazado';
  END IF;

  IF (SELECT count(*) FROM public.pharmacies ph JOIN ff_cleanup_pharmacy t ON t.id = ph.id)
     <> (SELECT count(*) FROM ff_cleanup_pharmacy) THEN
    RAISE EXCEPTION 'alguna farmacia objetivo ya no existe';
  END IF;
  IF (SELECT count(*) FROM public.profiles p JOIN ff_cleanup_account a ON a.email = p.email)
     <> (SELECT count(*) FROM ff_cleanup_account) THEN
    RAISE EXCEPTION 'alguna cuenta objetivo ya no existe';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.profiles p
      JOIN ff_cleanup_account a ON a.email = p.email
      JOIN public.platform_user_roles pur ON pur.profile_id = p.id
      JOIN public.platform_roles pr ON pr.id = pur.platform_role_id
     WHERE pr.key = 'PLATFORM_SUPERADMIN'
  ) THEN
    RAISE EXCEPTION 'la lista incluye un SuperAdmin';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.pharmacy_memberships m
      JOIN public.profiles p ON p.id = m.profile_id
      JOIN ff_cleanup_account a ON a.email = p.email
     WHERE m.pharmacy_id NOT IN (SELECT id FROM ff_cleanup_pharmacy)
  ) THEN
    RAISE EXCEPTION 'una cuenta objetivo pertenece a otra farmacia';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.pharmacy_memberships m
      JOIN public.profiles p ON p.id = m.profile_id
     WHERE m.pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy)
       AND p.email NOT IN (SELECT email FROM ff_cleanup_account)
  ) THEN
    RAISE EXCEPTION 'hay un miembro que no esta en la lista de cuentas';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.pharmacy_orders o
      JOIN public.profiles p ON p.id = o.customer_profile_id
     WHERE o.pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy)
       AND p.email NOT IN (SELECT email FROM ff_cleanup_account)
  ) THEN
    RAISE EXCEPTION 'un pedido pertenece a una cuenta que se conserva';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.kiosk_assets
     WHERE current_pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy)
  ) THEN
    RAISE EXCEPTION 'un activo fisico de kiosko esta vinculado a una farmacia objetivo';
  END IF;
END
$ff_guard$;

DELETE FROM public.pharmacy_order_line_price_events
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_order_change_events
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_order_returns
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_order_items
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_orders
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_products
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_assistant_client_turns
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_assistant_consultations
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_commercial_trials
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.commercial_contracts
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.commercial_quotes
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.commercial_launch_seat_reservations
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.commercial_launch_seat_events
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_memberships
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_entitlements
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.subscriptions
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_branding
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_settings
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.public_entrypoints
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.kiosk_asset_assignments
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.audit_logs
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.activity_events
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacy_billing_profile_audit
 WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy);
DELETE FROM public.pharmacies
 WHERE id IN (SELECT id FROM ff_cleanup_pharmacy);

DELETE FROM auth.users u
 USING public.profiles p, ff_cleanup_account a
 WHERE u.id = p.id
   AND p.email = a.email;

DO $ff_check$
DECLARE
  r record;
  n int;
BEGIN
  FOR r IN
    SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema
       AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name = 'pharmacy_id'
       AND t.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format(
      'SELECT count(*) FROM public.%I WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy)',
      r.table_name
    ) INTO n;
    IF n <> 0 THEN
      RAISE EXCEPTION 'quedan % filas en %', n, r.table_name;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.kiosk_assets
     WHERE current_pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy)
  ) THEN
    RAISE EXCEPTION 'un activo fisico quedo vinculado a una farmacia borrada';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.commercial_launch_seat_reservations
     WHERE pharmacy_id IN (SELECT id FROM ff_cleanup_pharmacy)
        OR (status = 'active' AND pharmacy_id IS NULL)
  ) THEN
    RAISE EXCEPTION 'queda una plaza promocional de una farmacia objetivo';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles p
     JOIN ff_cleanup_account a ON a.email = p.email
  ) OR EXISTS (
    SELECT 1 FROM auth.users u
     JOIN ff_cleanup_account a ON a.email = u.email
  ) THEN
    RAISE EXCEPTION 'queda una cuenta objetivo';
  END IF;

  IF (SELECT count(*) FROM public.ff_master_catalog_products) <> (SELECT master FROM ff_keep)
     OR (SELECT count(*) FROM public.ff_catalog_categories) <> (SELECT categories FROM ff_keep)
     OR (SELECT count(*) FROM public.platform_suppliers) <> (SELECT suppliers FROM ff_keep)
     OR (SELECT count(*) FROM public.commercial_tariff_versions) <> (SELECT tariffs FROM ff_keep)
     OR (SELECT count(*) FROM public.email_templates) <> (SELECT templates FROM ff_keep)
     OR (SELECT count(*) FROM public.kiosk_assets) <> (SELECT assets FROM ff_keep)
     OR (SELECT count(*)
           FROM public.profiles p
           JOIN public.platform_user_roles pur ON pur.profile_id = p.id
           JOIN public.platform_roles pr ON pr.id = pur.platform_role_id
          WHERE pr.key = 'PLATFORM_SUPERADMIN') <> (SELECT superadmins FROM ff_keep)
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE email = 'farmafacil.rebotech@gmail.com')
     OR NOT EXISTS (SELECT 1 FROM public.kiosk_assets WHERE asset_code = 'KSK-0001' AND status = 'warehouse' AND current_pharmacy_id IS NULL)
  THEN
    RAISE EXCEPTION 'la limpieza ha modificado datos estructurales';
  END IF;
END
$ff_check$;

\if :{?ff_apply}
SELECT 1/0 WHERE :'ff_apply' IS DISTINCT FROM 'APLICAR';
COMMIT;
\echo 'Limpieza aplicada.'
\else
ROLLBACK;
\echo 'ROLLBACK: no se ha pasado ff_apply=APLICAR. No se ha borrado nada.'
\endif
