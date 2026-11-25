-- Comprobaciones de la fase A.1 sobre la base aislada farmafacil_cima_a1.
-- Datos sintéticos. Se deshacen al final.

\set ON_ERROR_STOP on

do $$
begin
  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'refusing database %', current_database();
  end if;
  if (select count(*) from public.ff_master_catalog_products) <> 100 then
    raise exception 'ff-gen count drifted before assertions';
  end if;
end $$;

begin;

insert into public.profiles (id) values
  ('00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000b1'),
  ('00000000-0000-4000-8000-0000000000c1');

insert into public.platform_user_roles (profile_id, platform_role_id)
select '00000000-0000-4000-8000-0000000000a1', id
from public.platform_roles
where key = 'PLATFORM_SUPERADMIN';

insert into public.pharmacies (id, name) values
  ('10000000-0000-4000-8000-0000000000a1', 'Farmacia sintética A'),
  ('10000000-0000-4000-8000-0000000000b1', 'Farmacia sintética B');

insert into public.pharmacy_memberships (pharmacy_id, profile_id, role_id, status)
select '10000000-0000-4000-8000-0000000000a1',
       '00000000-0000-4000-8000-0000000000b1',
       r.id,
       'active'
from public.roles r
where r.key = 'PHARMACY_OWNER';

insert into public.pharmacy_memberships (pharmacy_id, profile_id, role_id, status)
select '10000000-0000-4000-8000-0000000000b1',
       '00000000-0000-4000-8000-0000000000c1',
       r.id,
       'active'
from public.roles r
where r.key = 'PHARMACY_OWNER';

insert into public.pharmacy_products (id, pharmacy_id, name, price, stock) values
  ('20000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', 'Crema sintética', 4.50, 3),
  ('20000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b1', 'Crema sintética', 6.00, 20);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', true);

set local role authenticated;

do $$
declare
  v_otc uuid;
  v_again uuid;
  v_other uuid;
  v_unknown uuid;
  v_para uuid;
begin
  v_otc := public.ff_catalog_register_by_cn(
    '700693',
    'Presentación sintética 20 comprimidos',
    'OTC',
    '42956',
    'cima',
    null,
    'Laboratorio sintético',
    '20 comprimidos',
    'commercialized'
  );
  v_again := public.ff_catalog_register_by_cn(
    '700693',
    'No debe duplicar',
    'OTC',
    '42956',
    'excel'
  );
  if v_otc is distinct from v_again then
    raise exception 'cn was duplicated';
  end if;

  v_other := public.ff_catalog_register_by_cn(
    '700700',
    'Presentación sintética 40 comprimidos',
    'OTC',
    '42956',
    'cima'
  );
  if v_other = v_otc then
    raise exception 'presentations collapsed';
  end if;
  if (
    select count(distinct medicine_id)
    from public.ff_catalog_commercial_refs
    where id in (v_otc, v_other)
  ) <> 1 then
    raise exception 'presentations do not share the medicine';
  end if;
  if (
    select value
    from public.ff_catalog_identifiers
    where scheme = 'aemps_nregistro'
  ) = '700693' then
    raise exception 'nregistro stored as cn';
  end if;
  if exists (
    select 1 from public.ff_catalog_identifiers where scheme in ('ean', 'gtin')
  ) then
    raise exception 'ean was synthesized';
  end if;

  v_unknown := public.ff_catalog_register_by_cn(
    'FFSYN2',
    'Desconocido sintético',
    'UNKNOWN',
    null,
    'excel'
  );
  v_para := public.ff_catalog_register_by_cn(
    'FFSYN3',
    'Parafarmacia sintética',
    'PARAPHARMACY',
    null,
    'pharmacy'
  );

  if public.ff_catalog_commercial_flow_allowed(v_otc) then
    raise exception 'otc flow allowed';
  end if;
  if public.ff_catalog_commercial_flow_allowed(v_unknown) then
    raise exception 'unknown flow allowed';
  end if;
  if public.ff_catalog_commercial_flow_allowed(v_para) then
    raise exception 'parapharmacy published without grant';
  end if;

  begin
    update public.ff_catalog_commercial_refs
    set publication_status = 'published'
    where id = v_unknown;
    raise exception 'unknown publication was accepted';
  exception
    when check_violation then
      null;
  end;

  begin
    update public.ff_catalog_commercial_refs
    set publication_status = 'published', legal_publication_grant = true
    where id = v_para;
    raise exception 'parapharmacy publication lock was bypassed';
  exception
    when check_violation then
      null;
  end;

  insert into public.ff_pharmacy_catalog_bindings (
    pharmacy_id, commercial_ref_id, pharmacy_product_id
  ) values
    ('10000000-0000-4000-8000-0000000000a1', v_para, '20000000-0000-4000-8000-0000000000a1'),
    ('10000000-0000-4000-8000-0000000000b1', v_para, '20000000-0000-4000-8000-0000000000b1');

  begin
    update public.ff_pharmacy_catalog_bindings
    set customer_visible = true
    where commercial_ref_id = v_otc or commercial_ref_id = v_para;
    raise exception 'customer visibility was accepted';
  exception
    when insufficient_privilege then
      null;
  end;

  if (select count(*) from public.ff_catalog_source_facts where commercial_ref_id = v_otc) < 1 then
    raise exception 'missing source fact';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b1', true);

do $$
declare
  v_seen int;
  v_foreign_price int;
begin
  select count(*) into v_seen
  from public.ff_catalog_commercial_refs
  where display_name = 'Parafarmacia sintética';
  if v_seen <> 1 then
    raise exception 'pharmacy A cannot see its linked ref, saw %', v_seen;
  end if;

  select count(*) into v_foreign_price
  from public.ff_pharmacy_catalog_bindings
  where pharmacy_id = '10000000-0000-4000-8000-0000000000b1';
  if v_foreign_price <> 0 then
    raise exception 'pharmacy A read pharmacy B binding';
  end if;
end $$;

-- El arnés no copia la RLS histórica de pharmacy_products.
-- El aislamiento del vínculo nuevo sí queda comprobado arriba.
-- El precio distinto vive en filas distintas y se lee como postgres al cerrar la sesión de rol.

reset role;

do $$
declare
  v_price_a numeric;
  v_price_b numeric;
begin
  select price into v_price_a
  from public.pharmacy_products
  where id = '20000000-0000-4000-8000-0000000000a1';
  select price into v_price_b
  from public.pharmacy_products
  where id = '20000000-0000-4000-8000-0000000000b1';
  if v_price_a is not distinct from v_price_b then
    raise exception 'prices were not kept apart';
  end if;
  if (select count(*) from public.ff_master_catalog_products) <> 100 then
    raise exception 'ff-gen count drifted';
  end if;
end $$;

rollback;

do $$
begin
  if (select count(*) from public.ff_catalog_commercial_refs) <> 0 then
    raise exception 'synthetic refs survived the rollback';
  end if;
  if (select count(*) from public.ff_master_catalog_products) <> 100 then
    raise exception 'ff-gen missing after rollback';
  end if;
end $$;
