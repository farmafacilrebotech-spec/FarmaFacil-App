#!/usr/bin/env node
/**
 * Comprueba que completar desde el Maestro no altera precio, stock,
 * disponibilidad ni visibilidad. Restaura los campos tocados.
 */
process.env.FF_SUPABASE_TARGET = process.env.FF_SUPABASE_TARGET || 'staging';

const PROFILE = '27d68289-8ba0-42c8-a1ab-60925b8ab544';
const PILOT = 'f55f94af-2d0f-424b-81d3-a4f687abd495';
const { withSuperAdmin } = await import('../../lib/catalog/isolated-db.ts');

const result = await withSuperAdmin(PROFILE, async (client) => {
  const preview = await client.query(`select public.ff_catalog_pharmacy_enrich_preview($1::uuid) as result`, [PILOT]);
  const rows = preview.rows[0].result.rows ?? [];
  const target = rows[0];
  if (!target) throw new Error('No hay coincidencia verificada en la farmacia piloto.');
  const before = await client.query(
    `select name, brand, category, description, price, stock, availability_status, is_active
     from public.pharmacy_products where id = $1::uuid and pharmacy_id = $2::uuid`,
    [target.productId, PILOT]
  );
  const applied = await client.query(
    `select public.ff_catalog_pharmacy_enrich_apply($1::uuid, $2::uuid[], $3::text[]) as result`,
    [PILOT, [target.productId], ['description', 'brand', 'category']]
  );
  const after = await client.query(
    `select name, brand, category, description, price, stock, availability_status, is_active
     from public.pharmacy_products where id = $1::uuid and pharmacy_id = $2::uuid`,
    [target.productId, PILOT]
  );
  return {
    productId: target.productId,
    preview: rows.length,
    applied: applied.rows[0].result,
    before: before.rows[0],
    after: after.rows[0],
    priceUnchanged: String(before.rows[0].price) === String(after.rows[0].price),
    stockUnchanged: String(before.rows[0].stock) === String(after.rows[0].stock),
    availabilityUnchanged: before.rows[0].availability_status === after.rows[0].availability_status,
    visibilityUnchanged: before.rows[0].is_active === after.rows[0].is_active,
    nameUnchanged: before.rows[0].name === after.rows[0].name,
  };
});

console.log(JSON.stringify(result, null, 2));
if (!result.priceUnchanged || !result.stockUnchanged || !result.availabilityUnchanged || !result.visibilityUnchanged) {
  throw new Error('El enriquecimiento alteró campos locales protegidos.');
}
