/**
 * npm run test:kiosk-create-order-143
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const FILE =
  'supabase/migrations/143_kiosk_create_order_eligibility_guard_v1.sql';

describe('migración 143 kiosk create_order eligibility', () => {
  it('existe y refuerza elegibilidad en create_order', () => {
    assert.ok(existsSync(FILE));
    const sql = readFileSync(FILE, 'utf8');
    assert.match(sql, /ff_kiosk_create_order_v1/);
    assert.match(sql, /ff_public_catalog_product_eligible_v1/);
    assert.match(sql, /ff_pharmacy_product_visible_in_active_catalog/);
    assert.match(sql, /product_not_requestable/);
    assert.match(sql, /product_unavailable/);
    assert.ok(!/\bDELETE\s+FROM\b/i.test(sql));
    assert.ok(!/cima/i.test(sql));
  });
});
