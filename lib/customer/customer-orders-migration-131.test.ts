import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '131_customer_orders_express_quote_flag_v1.sql';

describe('migración 131 customer orders express flag', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');

  it('número 131 sin colisión', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    assert.deepEqual(
      readdirSync(DIR).filter((f) => f.startsWith('131_')),
      [FILE]
    );
  });

  it('añade expressQuotePending y guarda STAGING', () => {
    assert.match(sql, /expressQuotePending/);
    assert.match(sql, /requires_decision/);
    assert.match(sql, /app\.ff_environment/);
    assert.ok(!/\bDELETE\s+FROM\b/i.test(sql));
    assert.ok(!/cima/i.test(sql));
  });
});
