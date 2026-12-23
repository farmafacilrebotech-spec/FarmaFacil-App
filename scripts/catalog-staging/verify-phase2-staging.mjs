#!/usr/bin/env node
/**
 * Pruebas de fase 2 en STAGING. No publica. No confirma Hefame.
 * No envía documentación comercial a servicios externos.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.FF_SUPABASE_TARGET = process.env.FF_SUPABASE_TARGET || 'staging';
process.env.FF_CATALOG_MASTER_STAGING = process.env.FF_CATALOG_MASTER_STAGING || '1';

const PROFILE = '27d68289-8ba0-42c8-a1ab-60925b8ab544';
const TAURA = 'c792864b-7a6b-4491-9a6f-596050b0ed44';

const { withSuperAdmin } = await import('../../lib/catalog/isolated-db.ts');
const { loadCoverageBoard } = await import('../../lib/catalog/coverage-admin.ts');
const { detectProductCrops } = await import('../../lib/catalog/doc-import/crop.ts');
const { analyzeCatalogDocument } = await import('../../lib/catalog/doc-import/pipeline.ts');
const { auditCatalogAiActivation } = await import('../../lib/catalog/ai-activation.ts');

const isdinPdf = '/Users/pilar/Desktop/Documentos/Productos F+/Compra Productos Isdin _ F+Online.pdf';
const isdinPhotos = [
  '/Users/pilar/Desktop/Imágenes catálogo/ISDIN REPARADOR LABIAL STICK 4 G AZUL.jpg',
  '/Users/pilar/Desktop/Imágenes catálogo/FOTOPROT ISDIN FUSION WATER SPF 50 ULTRA-LIG OIL FREE 50 ML.jpg',
];

const coverage = await loadCoverageBoard(PROFILE);
const ai = auditCatalogAiActivation();

const crops = [];
for (const path of isdinPhotos) {
  if (!existsSync(path)) {
    crops.push({ path, found: false });
    continue;
  }
  const bytes = new Uint8Array(readFileSync(path));
  const detected = detectProductCrops({
    fileName: path.split('/').pop(),
    mimeType: 'image/jpeg',
    bytes,
    kind: 'product',
    locator: 'foto local ISDIN',
    identifier: null,
  });
  crops.push({ file: path.split('/').pop(), found: true, crops: detected.length, originalBytes: bytes.byteLength });
}

let pdf = { found: false };
if (existsSync(isdinPdf)) {
  const bytes = new Uint8Array(readFileSync(isdinPdf));
  const analyzed = await analyzeCatalogDocument({
    name: 'isdin-fonline.pdf',
    bytes,
    known: [],
  });
  pdf = {
    found: true,
    pages: analyzed.pages,
    detected: analyzed.summary.detected,
    photos: analyzed.summary.photos,
    crops: analyzed.summary.crops ?? 0,
    review: analyzed.summary.review,
    medicines: analyzed.summary.medicines,
    recommendedPrices: analyzed.presentations.filter((row) => row.fields.some((field) => field.field === 'recommendedPrice')).length,
  };
}

const guards = await withSuperAdmin(PROFILE, async (client) => {
  const maestro = await client.query(`select count(*)::int as n from public.ff_catalog_commercial_refs`);
  const published = await client.query(`select count(*)::int as n from public.ff_catalog_commercial_refs where publication_status = 'published'`);
  const hefame = await client.query(`select status from public.ff_catalog_universal_imports where id = '3e570586-155c-41f5-977c-8fea7126cb02'`);
  const taura = await client.query(`select count(*)::int as n from public.pharmacy_products where pharmacy_id = $1::uuid`, [TAURA]);
  const pharmacy = await client.query(`select count(*)::int as n from public.pharmacy_products`);
  const prices = await client.query(`select count(*)::int as n from public.ff_catalog_recommended_prices`);
  const brands = await client.query(`
    select
      count(*) filter (where brand ilike '%isdin%' or laboratory_name ilike '%isdin%')::int as isdin,
      count(*) filter (where brand ilike '%bayer%' or laboratory_name ilike '%bayer%')::int as bayer,
      count(*) filter (where brand ilike '%dermmia%' or display_name ilike '%dermmia%')::int as dermmia,
      count(*) filter (where brand ilike '%olyvia%' or display_name ilike '%olyvia%' or brand ilike '%sweet%')::int as sweet
    from public.ff_catalog_commercial_refs
  `);
  return {
    maestro: maestro.rows[0].n,
    published: published.rows[0].n,
    hefame: hefame.rows[0]?.status ?? null,
    taura: taura.rows[0].n,
    pharmacy: pharmacy.rows[0].n,
    recommendedPrices: prices.rows[0].n,
    brands: brands.rows[0],
  };
});

console.log(JSON.stringify({ coverage, ai: { keyPresent: ai.keyPresent, callsAuthorized: ai.callsAuthorized, pending: ai.pending, estimatedCosts: ai.estimatedCosts }, crops, pdf, guards }, null, 2));

if (guards.maestro !== 46771 || guards.published !== 0 || guards.hefame !== 'analyzed' || guards.taura !== 0) {
  throw new Error('Las guardas de STAGING no se han conservado.');
}
