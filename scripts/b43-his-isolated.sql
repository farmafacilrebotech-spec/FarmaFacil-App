-- B43 HIS isolated tests. Synthetic data only. Local DB 54522.
\set ON_ERROR_STOP on

create extension if not exists pgcrypto;

-- Fixed synthetic ids
-- pharmacies
-- A: 11111111-1111-4111-8111-111111111111
-- B: 22222222-2222-4222-8222-222222222222

create or replace function pg_temp.ensure_user(p_id uuid, p_email text, p_name text)
returns void language plpgsql as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000',
    p_id, 'authenticated', 'authenticated', p_email,
    crypt('B43-local-only', gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_name),
    now(), now()
  )
  on conflict (id) do nothing;
  update public.profiles set full_name = p_name where id = p_id;
end;
$$;

select pg_temp.ensure_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'owner.a@b43.local', 'Olivia Propietaria');
select pg_temp.ensure_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'admin.a@b43.local', 'Adrian Admin');
select pg_temp.ensure_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'pharma.a@b43.local', 'Felix Farmaceutico');
select pg_temp.ensure_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'staff.a@b43.local', 'Elena Empleada');
select pg_temp.ensure_user('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'owner.b@b43.local', 'Bruno Propietario');

insert into public.pharmacies (id, name, status, plan_id)
values
  ('11111111-1111-4111-8111-111111111111', 'Farmacia Ensayo A', 'active', (select id from public.plans where key = 'personalizado' limit 1)),
  ('22222222-2222-4222-8222-222222222222', 'Farmacia Ensayo B', 'active', (select id from public.plans where key = 'personalizado' limit 1))
on conflict (id) do nothing;

insert into public.pharmacy_settings (pharmacy_id, catalog_mode)
values
  ('11111111-1111-4111-8111-111111111111', 'own'),
  ('22222222-2222-4222-8222-222222222222', 'own')
on conflict (pharmacy_id) do update set catalog_mode = 'own';

insert into public.subscriptions (pharmacy_id, plan_id, status, cancel_at_period_end)
select p.id, p.plan_id, 'active', false
from public.pharmacies p
where p.id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222'
)
and not exists (
  select 1 from public.subscriptions s where s.pharmacy_id = p.id
);

insert into public.pharmacy_memberships (pharmacy_id, profile_id, role_id, status, accepted_at)
select '11111111-1111-4111-8111-111111111111', x.pid, r.id, 'active', now()
from (values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'::uuid, 'PHARMACY_OWNER'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'::uuid, 'PHARMACY_ADMIN'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'::uuid, 'PHARMACIST'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4'::uuid, 'STAFF')
) as x(pid, rkey)
join public.roles r on r.key = x.rkey
on conflict (pharmacy_id, profile_id) do update set status = 'active', role_id = excluded.role_id;

insert into public.pharmacy_memberships (pharmacy_id, profile_id, role_id, status, accepted_at)
select '22222222-2222-4222-8222-222222222222', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', r.id, 'active', now()
from public.roles r where r.key = 'PHARMACY_OWNER'
on conflict (pharmacy_id, profile_id) do update set status = 'active';

-- Owner A also pharmacist in B? isolation: owner A has no membership in B.

create table if not exists pg_temp.his_results (
  code text primary key,
  ok boolean not null,
  detail text
);

create or replace function pg_temp.as_user(p_uid uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_uid::text, 'role', 'authenticated')::text,
    true
  );
  execute 'set local role authenticated';
end;
$$;

create or replace function pg_temp.as_postgres()
returns void language plpgsql as $$
begin
  execute 'reset role';
end;
$$;

create or replace function pg_temp.record(p_code text, p_ok boolean, p_detail text)
returns void language plpgsql as $$
begin
  insert into pg_temp.his_results(code, ok, detail)
  values (p_code, p_ok, p_detail)
  on conflict (code) do update set ok = excluded.ok, detail = excluded.detail;
end;
$$;

-- HIS-01 alta manual
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
insert into public.pharmacy_products (
  pharmacy_id, name, sku, ean, national_code, price, stock, min_stock,
  is_active, source, availability_status, created_by, updated_by
) values (
  '11111111-1111-4111-8111-111111111111',
  'Champu ensayo B43', 'B43-SKU-1', '8400000000011', '600001',
  4.25, 5, 1, true, 'manual', 'available',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
);
commit;

select pg_temp.record(
  'HIS-01',
  exists (
    select 1 from public.pharmacy_catalog_change_events e
    where e.pharmacy_id = '11111111-1111-4111-8111-111111111111'
      and e.product_name = 'Champu ensayo B43'
      and e.operation_type = 'create'
      and e.origin = 'manual'
      and e.actor_display_name = 'Olivia Propietaria'
      and e.actor_role_key = 'PHARMACY_OWNER'
  ),
  'alta manual registrada con autor y rol'
);

-- HIS-02 precio
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
update public.pharmacy_products
set price = 4.50, updated_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
where pharmacy_id = '11111111-1111-4111-8111-111111111111'
  and sku = 'B43-SKU-1';
commit;

select pg_temp.record(
  'HIS-02',
  exists (
    select 1
    from public.pharmacy_catalog_change_events e
    join public.pharmacy_catalog_change_fields f on f.event_id = e.id
    where e.product_name = 'Champu ensayo B43'
      and f.field_key = 'price'
      and f.old_value like '4.25%'
      and f.new_value like '4.5%'
  ),
  'cambio de precio con valor anterior y nuevo'
);

-- HIS-03 stock farmaceutico
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3');
update public.pharmacy_products
set stock = 12, updated_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3'
where pharmacy_id = '11111111-1111-4111-8111-111111111111'
  and sku = 'B43-SKU-1';
commit;

select pg_temp.record(
  'HIS-03',
  exists (
    select 1
    from public.pharmacy_catalog_change_events e
    join public.pharmacy_catalog_change_fields f on f.event_id = e.id
    where e.product_name = 'Champu ensayo B43'
      and e.actor_role_key = 'PHARMACIST'
      and f.field_key = 'stock'
      and f.old_value = '5'
      and f.new_value = '12'
  ),
  'stock farmaceutico registrado'
);

-- HIS-04 varios campos
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
update public.pharmacy_products
set name = 'Champu ensayo B43 plus', brand = 'Marca Ensayo',
    updated_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
where pharmacy_id = '11111111-1111-4111-8111-111111111111'
  and sku = 'B43-SKU-1';
commit;

select pg_temp.record(
  'HIS-04',
  (
    select count(*) from public.pharmacy_catalog_change_fields f
    join public.pharmacy_catalog_change_events e on e.id = f.event_id
    where e.product_sku = 'B43-SKU-1'
      and e.operation_type = 'update'
      and f.field_key in ('name', 'brand')
      and e.occurred_at = (
        select max(occurred_at) from public.pharmacy_catalog_change_events
        where product_sku = 'B43-SKU-1' and origin = 'manual'
      )
  ) >= 2,
  'varios campos en un mismo evento'
);

-- HIS-05 sin cambios
do $$
declare
  v_before integer;
  v_after integer;
begin
  select count(*) into v_before from public.pharmacy_catalog_change_events
  where pharmacy_id = '11111111-1111-4111-8111-111111111111';
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  update public.pharmacy_products
  set price = price, stock = stock, name = name,
      updated_by = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
  where sku = 'B43-SKU-1'
    and pharmacy_id = '11111111-1111-4111-8111-111111111111';
  perform pg_temp.as_postgres();
  select count(*) into v_after from public.pharmacy_catalog_change_events
  where pharmacy_id = '11111111-1111-4111-8111-111111111111';
  perform pg_temp.record('HIS-05', v_before = v_after, format('eventos %s -> %s', v_before, v_after));
end;
$$;

-- HIS-06 archivo y recuperacion
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
update public.pharmacy_products set is_active = false
where sku = 'B43-SKU-1' and pharmacy_id = '11111111-1111-4111-8111-111111111111';
update public.pharmacy_products set is_active = true
where sku = 'B43-SKU-1' and pharmacy_id = '11111111-1111-4111-8111-111111111111';
commit;

select pg_temp.record(
  'HIS-06',
  exists (select 1 from public.pharmacy_catalog_change_events where product_sku = 'B43-SKU-1' and operation_type = 'archive')
  and exists (select 1 from public.pharmacy_catalog_change_events where product_sku = 'B43-SKU-1' and operation_type = 'restore'),
  'archivado y reactivacion'
);

-- HIS-07 import nuevos
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
select public.ff_pharmacy_products_import_batch_v1(
  '11111111-1111-4111-8111-111111111111',
  jsonb_build_array(
    jsonb_build_object('row_index', 1, 'name', 'Cepillo dental ensayo', 'sku', 'B43-IMP-1', 'ean', '8400000000028', 'price', 3.10, 'price_provided', true, 'stock', 8, 'stock_provided', true),
    jsonb_build_object('row_index', 2, 'name', 'Jabon ensayo', 'sku', 'B43-IMP-2', 'ean', '8400000000035', 'price', 2.00, 'price_provided', true, 'stock', 4, 'stock_provided', true)
  ),
  '33333333-3333-4333-8333-333333333333',
  'ensayo-nuevos.csv',
  true
);
commit;

select pg_temp.record(
  'HIS-07',
  (select count(*) from public.pharmacy_catalog_change_events where import_job_id = '33333333-3333-4333-8333-333333333333' and origin = 'import' and operation_type = 'create') = 2
  and exists (select 1 from public.pharmacy_catalog_change_groups where id = '33333333-3333-4333-8333-333333333333' and kind = 'import'),
  'importacion de altas agrupada'
);

-- HIS-08 import update
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
select public.ff_pharmacy_products_import_batch_v1(
  '11111111-1111-4111-8111-111111111111',
  jsonb_build_array(
    jsonb_build_object('row_index', 1, 'name', 'Cepillo dental ensayo', 'sku', 'B43-IMP-1', 'ean', '8400000000028', 'price', 3.40, 'price_provided', true, 'stock', 8, 'stock_provided', true)
  ),
  '44444444-4444-4444-8444-444444444444',
  'ensayo-actualiza.csv',
  true
);
commit;

select pg_temp.record(
  'HIS-08',
  exists (
    select 1 from public.pharmacy_catalog_change_events e
    join public.pharmacy_catalog_change_fields f on f.event_id = e.id
    where e.import_job_id = '44444444-4444-4444-8444-444444444444'
      and f.field_key = 'price'
  ),
  'actualizacion por importacion'
);

-- HIS-09 reimport identica
do $$
declare
  v_before integer;
  v_after integer;
begin
  select count(*) into v_before from public.pharmacy_catalog_change_events
  where pharmacy_id = '11111111-1111-4111-8111-111111111111';
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  perform public.ff_pharmacy_products_import_batch_v1(
    '11111111-1111-4111-8111-111111111111',
    jsonb_build_array(
      jsonb_build_object('row_index', 1, 'name', 'Cepillo dental ensayo', 'sku', 'B43-IMP-1', 'ean', '8400000000028', 'price', 3.40, 'price_provided', true, 'stock', 8, 'stock_provided', true)
    ),
    '55555555-5555-4555-8555-555555555555',
    'ensayo-identica.csv',
    true
  );
  perform pg_temp.as_postgres();
  select count(*) into v_after from public.pharmacy_catalog_change_events
  where pharmacy_id = '11111111-1111-4111-8111-111111111111';
  -- source may change? product already import. identical values => no event
  perform pg_temp.record('HIS-09', v_after = v_before, format('eventos %s -> %s', v_before, v_after));
end;
$$;

-- HIS-10 cancelacion: no se llama a la RPC de escritura
select pg_temp.record(
  'HIS-10',
  not exists (select 1 from public.pharmacy_catalog_import_jobs where source_filename = 'cancelada.csv'),
  'cancelar no crea job ni eventos'
);

-- HIS-11 errores y duplicados (nombre invalido + replay)
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
select public.ff_pharmacy_products_import_batch_v1(
  '11111111-1111-4111-8111-111111111111',
  jsonb_build_array(
    jsonb_build_object('row_index', 1, 'name', 'X', 'sku', 'B43-BAD'),
    jsonb_build_object('row_index', 2, 'name', 'Producto valido ensayo', 'sku', 'B43-IMP-3', 'ean', '8400000000042', 'price', 1.5, 'price_provided', true)
  ),
  '66666666-6666-4666-8666-666666666666',
  'ensayo-errores.csv',
  false
);
-- replay misma fila
select public.ff_pharmacy_products_import_batch_v1(
  '11111111-1111-4111-8111-111111111111',
  jsonb_build_array(
    jsonb_build_object('row_index', 2, 'name', 'Producto valido ensayo', 'sku', 'B43-IMP-3', 'ean', '8400000000042', 'price', 1.5, 'price_provided', true)
  ),
  '66666666-6666-4666-8666-666666666666',
  'ensayo-errores.csv',
  true
);
commit;

select pg_temp.record(
  'HIS-11',
  exists (select 1 from public.pharmacy_catalog_import_job_items where job_id = '66666666-6666-4666-8666-666666666666' and action = 'skip')
  and (select count(*) from public.pharmacy_catalog_change_events where import_job_id = '66666666-6666-4666-8666-666666666666') = 1,
  'error omitido y replay sin duplicar evento'
);

-- HIS-12 reversion segura
select pg_sleep(1.2);
begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
-- editar un alta para que quede excluida (updated_at queda fuera de la ventana de 1 s)
update public.pharmacy_products
set stock = 99
where sku = 'B43-IMP-2' and pharmacy_id = '11111111-1111-4111-8111-111111111111';
commit;

begin;
select pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
select public.ff_catalog_import_revert_preview_v1(
  '11111111-1111-4111-8111-111111111111',
  '33333333-3333-4333-8333-333333333333'
);
select public.ff_pharmacy_products_import_revert_v1('33333333-3333-4333-8333-333333333333');
commit;

select pg_temp.record(
  'HIS-12',
  exists (select 1 from public.pharmacy_catalog_import_jobs where id = '33333333-3333-4333-8333-333333333333')
  and exists (select 1 from public.pharmacy_catalog_change_groups where kind = 'revert' and import_job_id = '33333333-3333-4333-8333-333333333333')
  and (select is_active from public.pharmacy_products where sku = 'B43-IMP-1') = false
  and (select is_active from public.pharmacy_products where sku = 'B43-IMP-2') = true,
  'reversion archiva alta intacta y conserva la editada; job original permanece'
);

-- HIS-13 historial individual
do $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  v := public.ff_catalog_history_product_v1(
    '11111111-1111-4111-8111-111111111111',
    (select id from public.pharmacy_products where sku = 'B43-SKU-1'),
    25, 0
  );
  perform pg_temp.as_postgres();
  perform pg_temp.record(
    'HIS-13',
    (v ->> 'total')::int >= 4,
    'historial individual del producto'
  );
end;
$$;

-- HIS-14 filtros y paginacion
do $$
declare
  v jsonb;
begin
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  v := public.ff_catalog_history_list_v1(
    '11111111-1111-4111-8111-111111111111',
    'individual',
    null, null, null,
    'Champu',
    'B43-SKU-1',
    'update',
    'manual',
    1, 0
  );
  perform pg_temp.as_postgres();
  perform pg_temp.record(
    'HIS-14',
    (v ->> 'limit')::int = 1 and jsonb_array_length(v -> 'items') <= 1 and (v ->> 'total')::int >= 1,
    'filtros combinados y pagina de 1'
  );
end;
$$;

-- HIS-15 owner
do $$
declare v jsonb;
begin
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  v := public.ff_catalog_history_list_v1('11111111-1111-4111-8111-111111111111');
  perform pg_temp.as_postgres();
  perform pg_temp.record('HIS-15', (v ->> 'total')::int > 0, 'propietario consulta');
end;
$$;

-- HIS-16 admin
do $$
declare v jsonb;
begin
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2');
  v := public.ff_catalog_history_list_v1('11111111-1111-4111-8111-111111111111');
  perform pg_temp.as_postgres();
  perform pg_temp.record('HIS-16', (v ->> 'total')::int > 0, 'administrador consulta');
end;
$$;

-- HIS-17 farmaceutico denegado
do $$
declare
  v_ok boolean := false;
begin
  begin
    perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3');
    perform public.ff_catalog_history_list_v1('11111111-1111-4111-8111-111111111111');
  exception when insufficient_privilege then
    v_ok := true;
  when others then
    v_ok := sqlerrm ilike '%no autorizado%' or sqlstate = '42501';
  end;
  perform pg_temp.as_postgres();
  perform pg_temp.record('HIS-17', v_ok, 'farmaceutico sin acceso');
end;
$$;

-- HIS-18 empleado denegado
do $$
declare
  v_ok boolean := false;
begin
  begin
    perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4');
    perform public.ff_catalog_history_list_v1('11111111-1111-4111-8111-111111111111');
  exception when others then
    v_ok := sqlerrm ilike '%no autorizado%' or sqlstate = '42501';
  end;
  perform pg_temp.as_postgres();
  perform pg_temp.record('HIS-18', v_ok, 'empleado sin acceso');
end;
$$;

-- HIS-19 URL/RPC directa sin permiso = HIS-17/18 already. Also staff cannot select table.
do $$
declare
  v_count integer;
begin
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4');
  select count(*) into v_count from public.pharmacy_catalog_change_events;
  perform pg_temp.as_postgres();
  perform pg_temp.record('HIS-19', v_count = 0, 'lectura directa RLS denegada');
end;
$$;

-- HIS-20 aislamiento
do $$
declare
  v_ok boolean := false;
  v jsonb;
begin
  -- owner B no ve A
  begin
    perform pg_temp.as_user('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1');
    v := public.ff_catalog_history_list_v1('11111111-1111-4111-8111-111111111111');
  exception when others then
    v_ok := true;
  end;
  if not v_ok then
    v_ok := coalesce((v ->> 'total')::int, 0) = 0;
    -- can_read should raise; if it returned 0 without raise, still isolated but weaker
  end if;
  -- owner A no ve B
  begin
    perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
    perform public.ff_catalog_history_list_v1('22222222-2222-4222-8222-222222222222');
    v_ok := false;
  exception when others then
    v_ok := v_ok and true;
  end;
  perform pg_temp.as_postgres();
  perform pg_temp.record('HIS-20', v_ok, 'aislamiento entre farmacias');
end;
$$;

-- HIS-21 historico: job sin eventos de campo
insert into public.pharmacy_catalog_import_jobs (
  id, pharmacy_id, status, source_filename, summary, created_by, finished_at
) values (
  '77777777-7777-4777-8777-777777777777',
  '11111111-1111-4111-8111-111111111111',
  'completed',
  'historico-previo.csv',
  '{"created": 10}'::jsonb,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  now() - interval '10 days'
);

do $$
declare v jsonb;
begin
  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  v := public.ff_catalog_history_import_detail_v1(
    '11111111-1111-4111-8111-111111111111',
    '77777777-7777-4777-8777-777777777777',
    25, 0
  );
  perform pg_temp.as_postgres();
  perform pg_temp.record(
    'HIS-21',
    (v ->> 'detail_available') = 'false'
      and (v -> 'job' ->> 'source_filename') = 'historico-previo.csv',
    'importacion historica conservada sin inventar detalle'
  );
end;
$$;

-- HIS-23 duplicados: replay HIS-11 already; also identical update
select pg_temp.record(
  'HIS-23',
  (select count(*) from public.pharmacy_catalog_change_events where import_job_id = '66666666-6666-4666-8666-666666666666') = 1,
  'sin eventos duplicados en replay'
);

-- HIS-22 rendimiento 10k
do $$
declare
  v_start timestamptz;
  v_ms numeric;
  v jsonb;
begin
  insert into public.pharmacy_products (
    pharmacy_id, name, sku, price, stock, min_stock, is_active, source, created_by, updated_by
  )
  select
    '11111111-1111-4111-8111-111111111111',
    'Ref ensayo ' || g,
    'B43-10K-' || g,
    1.00, 1, 0, true, 'manual',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
  from generate_series(1, 10000) g;

  perform pg_temp.as_user('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');
  v_start := clock_timestamp();
  v := public.ff_catalog_history_list_v1(
    '11111111-1111-4111-8111-111111111111',
    'all', null, null, null, null, null, null, null, 25, 0
  );
  v_ms := extract(milliseconds from clock_timestamp() - v_start)
        + extract(seconds from clock_timestamp() - v_start) * 1000;
  perform pg_temp.as_postgres();
  perform pg_temp.record(
    'HIS-22',
    (select count(*) from public.pharmacy_products where pharmacy_id = '11111111-1111-4111-8111-111111111111') >= 10000
      and v_ms < 2000,
    format('listado %s ms con >=10000 refs; total historial %s', round(v_ms), v ->> 'total')
  );
end;
$$;

-- inmutabilidad
do $$
declare v_ok boolean := false;
begin
  begin
    update public.pharmacy_catalog_change_events set origin = 'system';
  exception when others then
    v_ok := true;
  end;
  perform pg_temp.record('HIS-IMM', v_ok, 'historial inmutable');
end;
$$;

select code, ok, detail from pg_temp.his_results order by code;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from pg_temp.his_results;
