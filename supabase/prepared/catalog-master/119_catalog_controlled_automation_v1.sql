-- Preparada desde supabase/migrations/119_catalog_controlled_automation_v1.sql
-- La migración original no se modifica. Sigue siendo el registro aplicado en farmafacil_cima_a1.
-- Esta copia no entra en supabase/migrations. Su número definitivo se asigna al elegir la rama de integración.
-- Rechaza producción, STAGING y la base histórica. Exige la autorización de sesión «preparado».

-- =============================================================================
-- 119_catalog_controlled_automation_v1.sql
-- Permite pausar un trabajo y guardar una resolución automática sin
-- convertirla en una aceptación humana. Solo en la base aislada.
-- =============================================================================

do $$
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)' then
    raise exception 'catalog_prepared_refuses_shared_database'
      using errcode = '42501';
  end if;
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'preparado' then
    raise exception 'catalog_prepared_requires_explicit_authorization'
      using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_prepared_database_mismatch'
      using errcode = '42501';
  end if;
  if current_database() = 'farmafacil_cima_a1'
     or current_setting('ff.catalog_target_database', true) = 'farmafacil_cima_a1' then
    raise exception 'catalog_prepared_refuses_historical_database'
      using errcode = '42501';
  end if;
end $$;

alter table public.ff_catalog_intelligence_jobs
  drop constraint if exists ff_catalog_intelligence_job_status_chk;
alter table public.ff_catalog_intelligence_jobs
  add constraint ff_catalog_intelligence_job_status_chk check (
    status = any (array['queued', 'running', 'paused', 'completed', 'cancelled', 'error'])
  );

alter table public.ff_catalog_intelligence_proposals
  drop constraint if exists ff_catalog_intelligence_proposal_status_chk;
alter table public.ff_catalog_intelligence_proposals
  add constraint ff_catalog_intelligence_proposal_status_chk check (
    validation_status = any (array['pending', 'accepted', 'rejected', 'automatic', 'recorded'])
  );
