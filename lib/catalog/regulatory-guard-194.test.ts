import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync('supabase/migrations/194_catalog_correction_rules_v1.sql', 'utf8');
const down = readFileSync('supabase/proposed/194_catalog_correction_rules_v1.down.sql', 'utf8');
const PUBLIC_FUNCTIONS = [
  'ff_public_catalog_list_v1',
  'ff_kiosk_search_products_v1',
  'ff_public_catalog_create_request_v1',
  'ff_public_catalog_product_for_reorder_v1',
  'ff_kiosk_create_order_v1',
];

test('el bloqueo regulatorio cubre los cinco circuitos públicos y conserva el filtro anterior', () => {
  for (const name of PUBLIC_FUNCTIONS) {
    assert.ok(sql.includes(`('${name}'`), name);
    assert.ok(down.includes(`'${name}'`), name);
  }
  assert.match(sql, /AND NOT public\.ff_public_product_regulatory_block_v1\(pr\.national_code, pr\.ean\) ' \|\| v_old/);
  assert.match(sql, /OR NOT public\.ff_public_catalog_product_eligible_v1\(/);
  assert.match(sql, /regulatory_guard_unexpected_body/);
});

test('la clase sale del CN y no del nombre ni de la categoría', () => {
  const body = sql.slice(sql.indexOf('create function public.ff_product_regulatory_status_v1'), sql.indexOf('create function public.ff_public_product_regulatory_block_v1'));
  assert.match(body, /i\.scheme = 'cn'/);
  assert.doesNotMatch(body, /p_name|display_name|p_category|classification_status/);
  for (const reason of ['medicamento_oficial', 'datos_contradictorios', 'clase_oficial_desconocida', 'cn_de_medicamento_sin_verificar']) {
    assert.ok(body.includes(`'${reason}'`), reason);
  }
});

test('nada de la 194 se abre a visitantes ni publica', () => {
  assert.doesNotMatch(sql, /grant [^;]* to (anon|public)\b/i);
  assert.doesNotMatch(sql, /'published'|update public\.(pharmacy_products|ff_catalog_commercial_refs)/i);
  assert.match(sql, /catalog_staging_requires_explicit_authorization/);
});
