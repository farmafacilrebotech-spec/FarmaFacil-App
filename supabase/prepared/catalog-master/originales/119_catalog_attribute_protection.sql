-- =============================================================================
-- 119_catalog_attribute_protection.sql
-- Atributos protegidos y discrepancias. No publica, no toca el maestro
-- comercial y no se aplica fuera de la base aislada.
-- =============================================================================

do $$
begin
  if current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)' then
    raise exception 'catalog_attribute_protection_refuses_shared_database'
      using errcode = '42501';
  end if;
  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'catalog_attribute_protection_refuses_unexpected_database'
      using errcode = '42501';
  end if;
end $$;

alter table public.ff_catalog_intelligence_proposals
  add column if not exists is_protected boolean not null default false,
  add column if not exists discrepancy text,
  add column if not exists abstention_reason text;
