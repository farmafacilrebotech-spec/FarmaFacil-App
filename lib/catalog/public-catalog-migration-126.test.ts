import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '126_public_catalog_search_brand_medicine_guard_v1.sql';

describe('migración 126 (estática)', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');

  it('número 126 sin colisión', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    const with126 = readdirSync(DIR).filter((f) => f.startsWith('126_'));
    assert.deepEqual(with126, [FILE]);
  });

  it('no borra datos ni toca CIMA/contraseñas', () => {
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
    assert.ok(!/DROP\s+TABLE/i.test(code));
    assert.ok(!/cima/i.test(code));
    assert.ok(!/password/i.test(code));
    // Único UPDATE sobre productos: solo classification_status.
    // (El contador de pedidos de create_request, copiado de 072, es preexistente.)
    const updates = (
      code.match(/\bUPDATE\s+public\.pharmacy_products\s+\w*\s*SET\s+(\w+)/gi) ?? []
    );
    assert.equal(updates.length, 1);
    assert.match(updates[0], /SET\s+classification_status/i);
  });

  it('redefine list (con brand/ean/offset), create_request, kiosk y gate', () => {
    assert.match(sql, /ff_public_catalog_list_v1\(\s*p_public_id text,[\s\S]*p_offset integer DEFAULT 0/);
    assert.match(sql, /'brand', p\.brand/);
    assert.match(sql, /'ean', p\.ean/);
    assert.match(sql, /national_code/);
    assert.match(sql, /product_not_requestable/);
    assert.match(sql, /FUNCTION public\.ff_public_catalog_create_request_v1\(/);
    assert.match(sql, /FUNCTION public\.ff_kiosk_search_products_v1\(/);
    assert.match(sql, /FUNCTION public\.ff_public_qr_may_enter_preparing_v1\(/);
    assert.match(sql, /excluded_medicine/);
    assert.match(sql, /v_limit := greatest\(1, least\(COALESCE\(p_limit, 60\), 100\)\)/);
  });

  it('el gate ya no exige customer_accepted_at tras valorar', () => {
    const gate = sql.slice(sql.indexOf('FUNCTION public.ff_public_qr_may_enter_preparing_v1'));
    const body = gate.slice(0, gate.indexOf('COMMENT ON FUNCTION'));
    assert.ok(!body.includes('quote_awaiting_customer_acceptance'));
    assert.match(body, /lines_valued_at IS NOT NULL THEN\s+RETURN 'ok'/);
    assert.match(body, /quote_rejected/);
  });
});
