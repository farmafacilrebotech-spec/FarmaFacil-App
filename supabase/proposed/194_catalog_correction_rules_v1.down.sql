-- Reversión de 194. Borra las correcciones y reglas registradas: exportarlas antes.
-- No toca categorías, subcategorías, FF-GEN, importaciones ni referencias.
drop function if exists public.ff_classification_snapshot_v1();
drop function if exists public.ff_classification_rule_decide_v1(uuid, text, text);
drop function if exists public.ff_classification_rule_propose_v1(uuid, text, text, text, text);
drop function if exists public.ff_classification_record_v1(uuid, uuid, text, text, text, text, jsonb, jsonb, text, text);
drop function if exists public.ff_classification_actor_v1();
drop table if exists public.ff_catalog_classification_rule_audit;
drop table if exists public.ff_catalog_classification_rules;
drop table if exists public.ff_catalog_classification_corrections;
