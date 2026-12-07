-- Fixture exclusivo de la base histórica. No forma parte de la instalación limpia.
do $$
begin
  if current_database() <> 'farmafacil_cima_a1' then
    raise exception 'synthetic_dictionary_fixture_refuses_other_database' using errcode = '42501';
  end if;
  if current_setting('ff.catalog_fixture', true) is distinct from 'diccionario-sintetico' then
    raise exception 'synthetic_dictionary_fixture_requires_explicit_fixture' using errcode = '42501';
  end if;
end $$;

insert into public.ff_catalog_intelligence_dictionary
  (kind, scope, term, value, status, evidence)
select 'brand', 'global', term, term, 'approved', 'Marca del conjunto sintético B.1.4.1. No procede de un catálogo real.'
from (values ('NUBEL'), ('ORALIN'), ('BEBELIN'), ('NUTRIA'), ('VITANEX'), ('SANIX'), ('CAPILIA'), ('DUSOL')) as seed(term)
where not exists (
  select 1 from public.ff_catalog_intelligence_dictionary existing
  where existing.kind = 'brand' and lower(existing.term) = lower(seed.term)
);
