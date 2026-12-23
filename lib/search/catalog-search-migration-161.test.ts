import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '161_catalog_search_engine_v1.sql';
const FILE_PERF = '162_catalog_search_engine_perf_v1.sql';
const FILE_PRECISION = '163_catalog_search_precision_v1.sql';
const FILE_HAYSTACK = '164_catalog_search_haystack_v1.sql';

describe('migración 161 motor de búsqueda compartido (estática)', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');
  const sqlPerf = readFileSync(new URL(FILE_PERF, DIR), 'utf8');
  const sqlPrecision = readFileSync(new URL(FILE_PRECISION, DIR), 'utf8');

  it('número 161 sin colisión', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    const with161 = readdirSync(DIR).filter((f) => f.startsWith('161_'));
    assert.deepEqual(with161, [FILE]);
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

  it('aplica el matcher compartido antes de paginar en los tres canales', () => {
    assert.match(sql, /ff_catalog_search_match_v1/);
    assert.match(sql, /ff_kiosk_search_products_v1/);
    assert.match(sql, /ff_public_catalog_list_v1/);
    assert.match(sql, /ff_pharmacy_catalog_list_v1/);
    assert.match(sql, /ff_customer_catalog_product_visible_v1/);
    assert.match(sql, /ff_public_catalog_product_eligible_v1/);
    assert.match(sql, /profilactico/);
    assert.match(sql, /preservativo/);
    assert.equal(/OR pr\.name ILIKE/.test(sql), false);
  });

  it('162 prepara la consulta una vez y no borra productos', () => {
    assert.ok(existsSync(new URL(FILE_PERF, DIR)));
    const with162 = readdirSync(DIR).filter((f) => f.startsWith('162_'));
    assert.deepEqual(with162, [FILE_PERF]);
    assert.match(sqlPerf, /ff_search_prepare_v1/);
    assert.match(sqlPerf, /ff_catalog_search_match_prepared_v1/);
    assert.equal((sqlPerf.match(/v_plan := public\.ff_search_prepare_v1/g) || []).length, 3);
    const code = sqlPerf
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\s+public\.pharmacy_products\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
  });

  it('163 precisa el matcher sin tocar productos', () => {
    assert.ok(existsSync(new URL(FILE_PRECISION, DIR)));
    const with163 = readdirSync(DIR).filter((f) => f.startsWith('163_'));
    assert.deepEqual(with163, [FILE_PRECISION]);
    assert.match(sqlPrecision, /ff_search_derived_tags_v1/);
    assert.match(sqlPrecision, /ff_search_token_in_haystack_v1/);
    const code = sqlPrecision
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\s+public\.pharmacy_products\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
  });

  it('164 guarda el haystack sin tocar stock ni numeración 160', () => {
    const sqlHaystack = readFileSync(new URL(FILE_HAYSTACK, DIR), 'utf8');
    assert.ok(existsSync(new URL(FILE_HAYSTACK, DIR)));
    const with164 = readdirSync(DIR).filter((f) => f.startsWith('164_'));
    assert.deepEqual(with164, [FILE_HAYSTACK]);
    assert.ok(!readdirSync(DIR).some((f) => f.startsWith('160_')));
    assert.match(sqlHaystack, /search_haystack/);
    assert.match(sqlHaystack, /ff_catalog_search_match_haystack_v1/);
    const code = sqlHaystack
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\s+public\.pharmacy_products\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
    assert.match(sqlHaystack, /DISABLE TRIGGER pharmacy_products_catalog_history/);
  });
});
