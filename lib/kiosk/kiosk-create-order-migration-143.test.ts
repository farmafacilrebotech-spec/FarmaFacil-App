/**
 * npm run test:kiosk-create-order-143
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '143_kiosk_create_order_eligibility_guard_v1.sql';

describe('migración 143 kiosk create_order eligibility', () => {
  it('existe y refuerza elegibilidad en create_order', () => {
    const path = new URL(FILE, DIR);
    assert.ok(existsSync(path));
    const sql = readFileSync(path, 'utf8');
    assert.match(sql, /ff_kiosk_create_order_v1/);
    assert.match(sql, /ff_public_catalog_product_eligible_v1/);
    assert.match(sql, /ff_pharmacy_product_visible_in_active_catalog/);
    assert.match(sql, /product_not_requestable/);
    assert.match(sql, /product_unavailable/);
    assert.ok(!/\bDELETE\s+FROM\b/i.test(sql));
    // Comentario «Sin Maestro/CIMA» permitido; no debe haber integración CIMA.
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bcima\b/i.test(code));
  });
});
