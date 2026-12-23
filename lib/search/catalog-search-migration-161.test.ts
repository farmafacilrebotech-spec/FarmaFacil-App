import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '178_catalog_search_engine_v1.sql';
const FILE_PRECISION = '179_catalog_search_precision_v1.sql';
const FILE_HAYSTACK = '182_catalog_search_haystack_v1.sql';

describe('migración 178 motor de búsqueda compartido en STAGING (estática)', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');
  const sqlPrecision = readFileSync(new URL(FILE_PRECISION, DIR), 'utf8');

  it('conserva el motor 178 aunque exista otro archivo 178 de kiosko laboratorio', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    const with178 = readdirSync(DIR).filter((f) => f.startsWith('178_')).sort();
    assert.ok(with178.includes(FILE));
    assert.ok(with178.includes('178_kiosk_laboratory_assign_lock_v1.sql'));
    assert.ok(!readdirSync(DIR).includes('161_catalog_search_engine_v1.sql'));
    assert.ok(readdirSync(DIR).includes('180_catalog_master_enrichment_v1.sql'));
    assert.ok(readdirSync(DIR).includes('181_catalog_pharmacy_link_v1.sql'));
  });

  it('no borra productos ni toca stock comercial', () => {
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\s+public\.pharmacy_products\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
    assert.ok(!/DROP\s+TABLE/i.test(code));
  });

  it('prepara la consulta una vez y busca antes de paginar', () => {
    assert.match(sql, /ff_search_prepare_v1/);
    assert.match(sql, /ff_catalog_search_match_prepared_v1/);
    assert.match(sql, /ff_kiosk_search_products_v1/);
    assert.match(sql, /ff_public_catalog_list_v1/);
    assert.match(sql, /ff_pharmacy_catalog_list_v1/);
    assert.equal((sql.match(/v_plan := public\.ff_search_prepare_v1/g) || []).length, 3);
    assert.match(sql, /profilactico/);
    assert.match(sql, /preservativo/);
  });

  it('179 precisa el matcher 178 sin tocar Maestro ni productos', () => {
    assert.ok(existsSync(new URL(FILE_PRECISION, DIR)));
    const with179 = readdirSync(DIR).filter((f) => f.startsWith('179_'));
    assert.deepEqual(with179, [FILE_PRECISION]);
    assert.match(sqlPrecision, /ff_search_derived_tags_v1/);
    assert.match(sqlPrecision, /ff_search_token_in_haystack_v1/);
    assert.doesNotMatch(sqlPrecision, /ff_master_catalog_products/);
    const code = sqlPrecision
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\s+public\.pharmacy_products\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
  });

  it('182 guarda el haystack y no toca stock ni Maestro', () => {
    const sqlHaystack = readFileSync(new URL(FILE_HAYSTACK, DIR), 'utf8');
    assert.ok(existsSync(new URL(FILE_HAYSTACK, DIR)));
    const with182 = readdirSync(DIR).filter((f) => f.startsWith('182_'));
    assert.deepEqual(with182, [FILE_HAYSTACK]);
    assert.match(sqlHaystack, /search_haystack/);
    assert.match(sqlHaystack, /ff_catalog_search_match_haystack_v1/);
    assert.doesNotMatch(sqlHaystack, /ff_master_catalog_products/);
    const code = sqlHaystack
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\s+public\.pharmacy_products\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
    assert.match(sqlHaystack, /DISABLE TRIGGER pharmacy_products_set_updated_at/);
  });
});
