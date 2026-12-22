#!/usr/bin/env node
/**
 * Reescribe las copias preparadas del Maestro como migraciones 162–175.
 * No modifica las migraciones originales 107–119 de farmafacil_cima_a1.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const PREPARED = join(ROOT, 'supabase/prepared/catalog-master');
const OUT = join(ROOT, 'supabase/migrations');

const MAP = [
  ['107_catalog_commercial_identity_v1.sql', '162_catalog_commercial_identity_v1.sql'],
  ['108_catalog_cima_import_v1.sql', '163_catalog_cima_import_v1.sql'],
  ['109_catalog_cima_error_resolution_v1.sql', '164_catalog_cima_error_resolution_v1.sql'],
  ['110_catalog_sync_v1.sql', '165_catalog_sync_v1.sql'],
  ['111_catalog_master_admin_v1.sql', '166_catalog_master_admin_v1.sql'],
  ['112_catalog_sync_history_v1.sql', '167_catalog_sync_history_v1.sql'],
  ['113_catalog_master_sort_v1.sql', '168_catalog_master_sort_v1.sql'],
  ['114_catalog_nomenclator_accessories_v1.sql', '169_catalog_nomenclator_accessories_v1.sql'],
  ['115_catalog_universal_import_v1.sql', '170_catalog_universal_import_v1.sql'],
  ['116_catalog_master_indicators_identity_v1.sql', '171_catalog_master_indicators_identity_v1.sql'],
  ['117_catalog_import_sessions_v1.sql', '172_catalog_import_sessions_v1.sql'],
  ['118_catalog_intelligence_v1.sql', '173_catalog_intelligence_v1.sql'],
  ['119_catalog_attribute_protection.sql', '174_catalog_attribute_protection.sql'],
  ['119_catalog_controlled_automation_v1.sql', '175_catalog_controlled_automation_v1.sql'],
];

const STAGING_GUARD = `do $$
begin
  if current_database() = 'farmafacil_cima_a1' then
    raise exception 'catalog_staging_refuses_historical_database'
      using errcode = '42501';
  end if;
  if current_setting('ff.catalog_migration_authorization', true) is distinct from 'staging-autorizado' then
    raise exception 'catalog_staging_requires_explicit_authorization'
      using errcode = '42501';
  end if;
  if current_database() is distinct from current_setting('ff.catalog_target_database', true) then
    raise exception 'catalog_staging_database_mismatch'
      using errcode = '42501';
  end if;
end $$;`;

function replaceGuard(sql) {
  const start = sql.indexOf('do $$');
  const end = sql.indexOf('end $$;', start);
  if (start < 0 || end < 0) throw new Error('guard_missing');
  const block = sql.slice(start, end);
  if (!block.includes('current_database')) throw new Error('guard_unexpected');
  return `${sql.slice(0, start)}${STAGING_GUARD}${sql.slice(end + 'end $$;'.length)}`;
}

function stripPreparedHeader(sql) {
  return sql.replace(
    /^-- Preparada desde[\s\S]*?-- Rechaza producción, STAGING y la base histórica\. Exige la autorización de sesión «preparado»\.\n\n/,
    ''
  );
}

for (const [from, to] of MAP) {
  let sql = readFileSync(join(PREPARED, from), 'utf8');
  sql = stripPreparedHeader(sql);
  sql = replaceGuard(sql);
  sql = sql.replaceAll("kind = 'prepared-local'", "kind = 'staging'");
  sql = sql.replaceAll("kind = 'prepared-local'", "kind = 'staging'");
  sql = sql.replace(
    /if current_database\(\) ~\* '\(dazfdcjscnpfvhcyjddt\|gsnohwsvjxpjfcsstnfd\)'\n     or current_database\(\) = 'farmafacil_cima_a1' then\n    raise exception 'nomenclator_refuses_unexpected_database' using errcode = '42501';\n  end if;/,
    `if current_database() = 'farmafacil_cima_a1' then
    raise exception 'nomenclator_refuses_unexpected_database' using errcode = '42501';
  end if;`
  );
  const header = `-- ${to}
-- Integración STAGING del Maestro. Número nuevo: no reutiliza 107–119.
-- Las migraciones originales siguen aplicadas solo en farmafacil_cima_a1.
-- No aplicar en producción. Exige ff.catalog_migration_authorization = staging-autorizado.
-- No incorpora Hefame, marcas sintéticas, cuentas locales, precios ni stock.

`;
  writeFileSync(join(OUT, to), `${header}${sql}`);
  console.log(`wrote ${to}`);
}
