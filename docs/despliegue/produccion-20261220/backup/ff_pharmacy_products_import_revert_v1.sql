CREATE OR REPLACE FUNCTION public.ff_pharmacy_products_import_revert_v1(p_job_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_pharmacy_id uuid;
  v_created_total integer;
  v_reverted integer;
  v_modified integer;
  v_already_inactive integer;
  v_status text;
begin
  if v_uid is null then
    raise exception 'catalog_import: sesión requerida'
      using errcode = '42501';
  end if;
  if p_job_id is null then
    raise exception 'catalog_import: job_id requerido'
      using errcode = '22023';
  end if;

  select j.pharmacy_id into v_pharmacy_id
  from public.pharmacy_catalog_import_jobs j
  where j.id = p_job_id
  for update;

  if v_pharmacy_id is null then
    raise exception 'catalog_import: job no encontrado'
      using errcode = 'P0002';
  end if;

  if not (
    public.ff_has_platform_permission('platform.pharmacies.write')
    or (
      public.ff_has_pharmacy_permission(v_pharmacy_id, 'catalog.manage')
      and public.ff_pharmacy_is_operable(v_pharmacy_id)
    )
  ) then
    raise exception 'catalog_permission: se requiere catalog.manage'
      using errcode = '42501';
  end if;

  select count(*)::integer into v_created_total
  from public.pharmacy_catalog_import_job_items i
  where i.job_id = p_job_id
    and i.action = 'create'
    and i.product_id is not null;

  with candidates as (
    select p.id
    from public.pharmacy_catalog_import_job_items i
    join public.pharmacy_products p on p.id = i.product_id
    where i.job_id = p_job_id
      and i.action = 'create'
      and p.pharmacy_id = v_pharmacy_id
      and p.source = 'import'
      and p.is_active
      and p.updated_at <= p.created_at + interval '1 second'
    for update of p
  ),
  upd as (
    update public.pharmacy_products p
    set is_active = false,
        updated_by = v_uid
    from candidates c
    where p.id = c.id
    returning p.id
  )
  select count(*)::integer into v_reverted from upd;

  select count(*)::integer into v_already_inactive
  from public.pharmacy_catalog_import_job_items i
  join public.pharmacy_products p on p.id = i.product_id
  where i.job_id = p_job_id
    and i.action = 'create'
    and not p.is_active;

  -- Creados por el job que siguen activos (editados después): no se tocan.
  select count(*)::integer into v_modified
  from public.pharmacy_catalog_import_job_items i
  join public.pharmacy_products p on p.id = i.product_id
  where i.job_id = p_job_id
    and i.action = 'create'
    and p.is_active;

  v_status := case when v_modified = 0 then 'reverted' else 'partially_reverted' end;

  update public.pharmacy_catalog_import_jobs j
  set
    status = v_status,
    finished_at = coalesce(j.finished_at, now()),
    summary = j.summary || jsonb_build_object(
      'revert', jsonb_build_object(
        'at', now(),
        'by', v_uid,
        'reverted', v_reverted,
        'kept_active_modified', v_modified
      )
    )
  where j.id = p_job_id;

  return jsonb_build_object(
    'job_id', p_job_id,
    'status', v_status,
    'created_by_job', v_created_total,
    'reverted', v_reverted,
    'already_inactive', v_already_inactive - v_reverted,
    'kept_active_modified', v_modified
  );
end;
$function$

