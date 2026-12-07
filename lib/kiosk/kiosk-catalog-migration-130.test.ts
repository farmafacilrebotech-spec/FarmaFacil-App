import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const FILE = '130_kiosk_catalog_search_offset_v1.sql';

describe('migración 130 kiosk search offset (estática)', () => {
  const sql = readFileSync(new URL(FILE, DIR), 'utf8');

  it('número 130 sin colisión', () => {
    assert.ok(existsSync(new URL(FILE, DIR)));
    const with130 = readdirSync(DIR).filter((f) => f.startsWith('130_'));
    assert.deepEqual(with130, [FILE]);
  });

  it('no borra datos ni toca CIMA/contraseñas/precios', () => {
    const code = sql
      .split('\n')
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n');
    assert.ok(!/\bDELETE\s+FROM\b/i.test(code));
    assert.ok(!/\bTRUNCATE\b/i.test(code));
    assert.ok(!/DROP\s+TABLE/i.test(code));
    assert.ok(!/cima/i.test(code));
    assert.ok(!/password/i.test(code));
    assert.ok(!/\bUPDATE\b/i.test(code));
  });

  it('redefine RPC con p_offset/has_more y conserva elegibilidad 126', () => {
    assert.match(
      sql,
      /ff_kiosk_search_products_v1\(\s*p_credential_hash text,[\s\S]*p_offset integer DEFAULT 0/
    );
    assert.match(sql, /'has_more', v_has_more/);
    assert.match(sql, /ff_public_catalog_product_eligible_v1/);
    assert.match(sql, /v_limit := greatest\(1, least\(COALESCE\(p_limit, 40\), 80\)\)/);
    assert.ok(!/150/.test(sql), 'no reintroducir tope 150');
  });

  it('abortar si entorno production', () => {
    assert.match(sql, /app\.ff_environment/);
    assert.match(sql, /RAISE EXCEPTION '130:/);
  });
});
