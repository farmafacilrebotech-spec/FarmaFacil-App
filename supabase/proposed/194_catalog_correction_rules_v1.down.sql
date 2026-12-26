-- Reversión de 194. Borra las correcciones, reglas y el historial de campos: exportarlos antes.
-- AVISO: al retirar la sección D, los medicamentos sin otra señal vuelven a ser visibles al público.
-- No toca categorías, subcategorías, FF-GEN, importaciones ni referencias.
drop function if exists public.ff_classification_snapshot_v1();
drop function if exists public.ff_classification_rule_decide_v1(uuid, text, text);
drop function if exists public.ff_classification_rule_propose_v1(uuid, text, text, text, text);
drop function if exists public.ff_classification_record_v1(uuid, uuid, text, text, text, text, jsonb, jsonb, text, text);
drop function if exists public.ff_classification_actor_v1();
drop table if exists public.ff_catalog_classification_rule_audit;
drop table if exists public.ff_catalog_classification_rules;
drop table if exists public.ff_catalog_classification_corrections;
drop function if exists public.ff_catalog_row_history_v1(uuid);
drop function if exists public.ff_taxonomy_edit_v1(uuid, text, text, text);

do $$
declare
  v_fn text;
  v_def text;
begin
  foreach v_fn in array array[
    'ff_public_catalog_list_v1', 'ff_kiosk_search_products_v1', 'ff_public_catalog_create_request_v1',
    'ff_public_catalog_product_for_reorder_v1', 'ff_kiosk_create_order_v1'
  ] loop
    select pg_get_functiondef(p.oid) into v_def
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = v_fn;
    v_def := replace(v_def, 'AND NOT public.ff_public_product_regulatory_block_v1(pr.national_code, pr.ean) ', '');
    v_def := replace(v_def, 'public.ff_public_product_regulatory_block_v1(v_product.national_code, v_product.ean) OR ', '');
    if position('ff_public_product_regulatory_block_v1' in v_def) > 0 then
      raise exception 'regulatory_guard_revert_failed: %', v_fn;
    end if;
    execute v_def;
  end loop;
end $$;
drop function if exists public.ff_catalog_regulatory_incidents_v1();
drop function if exists public.ff_public_product_regulatory_block_v1(text, text);
drop function if exists public.ff_product_regulatory_status_v1(text, text);
drop function if exists public.ff_product_cn_codes_v1(text, text);
drop function if exists public.ff_catalog_row_change_v1(uuid, text, text, text, text, text);
drop table if exists public.ff_catalog_doc_row_changes;
