-- Reversión de 193. Solo STAGING. No toca las 26 categorías, las 5 subcategorías
-- persistidas, los alias, FF-GEN ni las referencias comerciales.

drop function if exists public.ff_taxonomy_revert_v1(uuid);
drop function if exists public.ff_taxonomy_decide_v1(uuid, text, text, boolean);
drop function if exists public.ff_taxonomy_propose_v1(text, text, text, text, boolean);
drop function if exists public.ff_taxonomy_snapshot_v1();
drop function if exists public.ff_taxonomy_require_write();
drop function if exists public.ff_taxonomy_slug(text);

drop table if exists public.ff_catalog_product_attributes;
drop table if exists public.ff_catalog_taxonomy_audit;
drop table if exists public.ff_catalog_taxonomy_proposals;
drop table if exists public.ff_catalog_product_types;

delete from public.ff_catalog_subcategories
 where slug like 'ff_test%'
    or name like 'FF-TEST%';
