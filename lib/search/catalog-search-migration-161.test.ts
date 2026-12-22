import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '178_catalog_search_engine_v1.sql';

describe('migración 178 motor de búsqueda compartido en STAGING (estática)', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');

  it('número 178 sin colisión con el Maestro 162-176', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    const with178 = readdirSync(DIR).filter((f) => f.startsWith('178_'));
    assert.deepEqual(with178, [FILE]);
    assert.ok(!readdirSync(DIR).includes('161_catalog_search_engine_v1.sql'));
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
});
