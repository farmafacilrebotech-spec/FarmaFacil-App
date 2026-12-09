import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '132_customer_order_detail_and_purchases_v1.sql';

describe('migración 132 customer order detail + purchases', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');

  it('número 132 sin colisión', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    assert.deepEqual(
      readdirSync(DIR).filter((f) => f.startsWith('132_')),
      [FILE]
    );
  });

  it('detalle propio, compras netas y aislamiento', () => {
    assert.match(sql, /ff_get_my_customer_order_v1/);
    assert.match(sql, /ff_list_my_customer_purchases_v1/);
    assert.match(sql, /customer_profile_id = v_uid/);
    assert.match(sql, /payment_status IN \('paid', 'waived', 'refunded'\)/);
    assert.match(sql, /status = 'delivered'/);
    assert.match(sql, /returned_quantity/);
    assert.match(sql, /app\.ff_environment/);
    assert.ok(!/customer_phone/i.test(sql));
    assert.ok(!/claim_order/i.test(sql));
    assert.ok(!/\bDELETE\s+FROM\b/i.test(sql));
    assert.ok(!/cima/i.test(sql));
  });
});
