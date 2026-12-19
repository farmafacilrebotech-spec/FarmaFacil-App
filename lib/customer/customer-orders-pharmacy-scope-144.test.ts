/**
 * npm run test:customer-orders-scope-144
 * Regresión: pedidos del área cliente filtrados por farmacia activa (mig. 144).
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '144_customer_orders_active_pharmacy_scope_v1.sql';

describe('migración 144 ámbito farmacia activa en Mis pedidos', () => {
  it('existe y filtra por public_id → pharmacy_id sin borrar histórico', () => {
    const path = new URL(FILE, DIR);
    assert.ok(existsSync(path));
    const sql = readFileSync(path, 'utf8');
    assert.match(sql, /ff_list_my_customer_orders_v1/);
    assert.match(sql, /p_public_id/);
    assert.match(sql, /pharmacy_id/);
    assert.match(sql, /ff_resolve_public_entrypoint_v1/);
    assert.ok(!/\bDELETE\s+FROM\b/i.test(sql));
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bcima\b/i.test(code));
  });
});
