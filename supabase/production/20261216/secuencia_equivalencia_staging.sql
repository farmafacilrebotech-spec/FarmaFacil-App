-- Secuencia ensayada el 16/12/2026 sobre la copia aislada del dump de ese día.
-- Usa los cuerpos originales de supabase/migrations. No copia filas de STAGING.
-- No etiqueta app.ff_environment: varias migraciones abortan si vale production,
-- y ese ajuste no autoriza. Hacen falta las dos variables de psql.
--
--   psql "$DATABASE_URL_PRODUCCION" \
--     -v ff_confirm=CONFIRMO-gsnohwsvjxpjfcsstnfd-EQUIVALENCIA-STAGING-2026-12-16 \
--     -v ff_ticket=PILAR-AUTORIZA-SECUENCIA-STAGING-2026-12-16 \
--     -f supabase/production/20261216/secuencia_equivalencia_staging.sql
--
-- Si un fichero falla, no continuar. Recuperación: restaurar el dump tomado
-- inmediatamente antes. No hay migración inversa.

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

-- psql no sustituye variables dentro de $$ . La comprobación va fuera.
SELECT 1/0
WHERE :'ff_confirm' IS DISTINCT FROM 'CONFIRMO-gsnohwsvjxpjfcsstnfd-EQUIVALENCIA-STAGING-2026-12-16'
   OR :'ff_ticket' IS DISTINCT FROM 'PILAR-AUTORIZA-SECUENCIA-STAGING-2026-12-16';

DO $ff_dest$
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
  IF v_env = 'production' THEN
    RAISE EXCEPTION 'app.ff_environment=production haria abortar 126-139 y 144. No etiquetar la base para ejecutar esta secuencia.';
  END IF;
  IF (SELECT count(*) FROM public.pharmacies) <> 3
     OR (SELECT count(*) FROM public.pharmacy_orders) <> 26
     OR (SELECT count(*) FROM public.pharmacy_order_items) <> 61
     OR (SELECT count(*) FROM public.pharmacy_products) <> 332
     OR (SELECT count(*) FROM public.profiles) <> 17 THEN
    RAISE EXCEPTION 'los conteos ya no son los del ensayo del 16/12. Parar y revisar la copia nueva.';
  END IF;
  IF to_regclass('public.ff_catalog_medicines') IS NOT NULL THEN
    RAISE EXCEPTION 'ff_catalog_medicines no forma parte de esta secuencia';
  END IF;
  IF to_regprocedure('public.ff_public_catalog_list_v1(text,text,integer,integer)') IS NOT NULL THEN
    RAISE EXCEPTION 'la secuencia ya esta aplicada';
  END IF;
END
$ff_dest$;

\ir ../../migrations/089_catalog_taxonomy_import_v1.sql
\ir ../../migrations/089_launch_seat_events_commitment_v1.sql
\ir ../../migrations/090_catalog_import_jobs_v1.sql
\ir ../../migrations/090_email_sends_mailbox_purposes_v1.sql
\ir ../../migrations/091_create_pharmacy_no_auto_trial_v1.sql
\ir ../../migrations/091_p0_disable_customer_claim_order_by_phone_v1.sql
\ir ../../migrations/092_launch_seat_expiry_extend_v1.sql
\ir ../../migrations/093_decouple_assign_plan_from_launch_seat_v1.sql
\ir ../../migrations/094_launch_seat_holder_self_reserve_v1.sql
\ir ../../migrations/095_commercial_trial_activate_with_plan_v1.sql
\ir ../../migrations/096_commercial_quote_cancelled_pdf_docs_v1.sql
\ir ../../migrations/097_commercial_contracts_v1.sql
\ir ../../migrations/098_cli_public_branding_order_items_rls_v1.sql
\ir ../../migrations/099_pharmacy_identity_sa_only_v1.sql
\ir ../../migrations/100_email_claim_manual_commercial_no_legal_basis_v1.sql
\ir ../../migrations/101_commercial_trial_set_plan_and_contract_guard_v1.sql
\ir ../../migrations/102_pharmacy_implantation_payments_v1.sql
\ir ../../migrations/103_platform_issuer_profile_v1.sql
\ir ../../migrations/104_platform_issuer_profile_rls_fix_v1.sql
\ir ../../migrations/105_kiosk_order_access_token_v1.sql
\ir ../../migrations/106_kiosk_order_valuation_modify_returns_v1.sql
\ir ../../migrations/107_price_pending_closed_orders_corrective_v1.sql
\ir ../../migrations/108_public_order_returns_on_access_token_v1.sql
\ir ../../migrations/119_assistant_customer_portal_channel_stt_v1.sql
\ir ../../migrations/120_assistant_public_context_defaults_faqs_v1.sql
\ir ../../migrations/121_customer_portal_consults_kiosk_block_v1.sql
\ir ../../migrations/122_public_qr_order_access_token_origin_v1.sql
\ir ../../migrations/123_orders_select_grant_public_qr_token_entrypoint_fix_v1.sql
\ir ../../migrations/124_customer_portal_consult_digest_extensions_v1.sql
\ir ../../migrations/125_pharmacy_products_name_sort_idx_v1.sql
\ir ../../migrations/126_public_catalog_search_brand_medicine_guard_v1.sql
\ir ../../migrations/127_order_price_pending_orientative_v1.sql
\ir ../../migrations/128_ordinary_vs_express_quote_gates_v1.sql
\ir ../../migrations/129_quote_token_requires_decision_v1.sql
\ir ../../migrations/130_kiosk_catalog_search_offset_v1.sql
\ir ../../migrations/131_customer_orders_express_quote_flag_v1.sql
\ir ../../migrations/132_customer_order_detail_and_purchases_v1.sql
\ir ../../migrations/133_customer_purchases_public_id_reorder_v1.sql
\ir ../../migrations/134_pharmacy_registered_alta_v1.sql
\ir ../../migrations/135_pharmacy_billing_profile_v1.sql
\ir ../../migrations/136_commercial_invoice_drafts_v1.sql
\ir ../../migrations/137_pharmacy_colegiado_official_code_v1.sql
\ir ../../migrations/138_commercial_quote_draft_edit_v1.sql
\ir ../../migrations/139_commercial_trial_readiness_plan_aware_v1.sql
\ir ../../migrations/140_pharmacy_products_on_request_availability_v1.sql
\ir ../../migrations/141_assistant_consult_thread_messages_v1.sql
\ir ../../migrations/142_public_catalog_rx_efg_oral_guard_v1.sql
\ir ../../migrations/143_kiosk_create_order_eligibility_guard_v1.sql
\ir ../../migrations/144_customer_orders_active_pharmacy_scope_v1.sql
\ir ../../migrations/145_assistant_resolve_without_extra_reply_v1.sql

DO $ff_after$
BEGIN
  IF (SELECT count(*) FROM public.pharmacies) <> 3
     OR (SELECT count(*) FROM public.pharmacy_orders) <> 26
     OR (SELECT count(*) FROM public.pharmacy_order_items) <> 61
     OR (SELECT count(*) FROM public.pharmacy_products) <> 332
     OR (SELECT count(*) FROM public.profiles) <> 17 THEN
    RAISE EXCEPTION 'verificacion: cambiaron los conteos de filas de produccion';
  END IF;
  IF (SELECT count(*) FROM public.pharmacy_order_items WHERE price_pending) <> 51 THEN
    RAISE EXCEPTION 'verificacion: price_pending distinto de 51 lineas';
  END IF;
  IF to_regprocedure('public.ff_public_catalog_list_v1(text,text,integer,integer)') IS NULL
     OR to_regprocedure('public.ff_pharmacy_assistant_get_consult_thread_v1(uuid,uuid,boolean)') IS NULL THEN
    RAISE EXCEPTION 'verificacion: faltan RPC de catalogo o de hilo de consultas';
  END IF;
  IF public.ff_public_catalog_product_eligible_v1('ALOCARE EFG 1 mg 28 COMPRIMIDOS', '', '') THEN
    RAISE EXCEPTION 'verificacion: un nombre EFG sigue siendo elegible';
  END IF;
  IF NOT public.ff_public_catalog_product_eligible_v1('Crema hidratante manos 75 ml', 'dermocosmetica', '') THEN
    RAISE EXCEPTION 'verificacion: una parafarmacia dejo de ser elegible';
  END IF;
END
$ff_after$;
