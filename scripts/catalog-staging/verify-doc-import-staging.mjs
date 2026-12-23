#!/usr/bin/env node
/**
 * Pruebas ficticias del importador documental en STAGING.
 * No publica. No toca Hefame, producción, Taurá ni precios/stock.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.FF_SUPABASE_TARGET = process.env.FF_SUPABASE_TARGET || 'staging';

const PROFILE = '27d68289-8ba0-42c8-a1ab-60925b8ab544';
const PILOT = 'f55f94af-2d0f-424b-81d3-a4f687abd495';
const TAURA = 'c792864b-7a6b-4491-9a6f-596050b0ed44';
const FICTITIOUS = '253dd936-04d7-4508-b377-8bafa656e77d';

const { withSuperAdmin } = await import('../../lib/catalog/isolated-db.ts');
const {
  createDocumentaryImport,
  processDocumentaryChunk,
  reviewDocumentaryRows,
} = await import('../../lib/catalog/doc-import/store.ts');
const { confirmDocumentaryImport, revertDocumentaryImport } = await import('../../lib/catalog/doc-import/confirm.ts');

function csv(name, body) {
  return { name, bytes: Buffer.from(body, 'utf8') };
}

async function counts() {
  return withSuperAdmin(PROFILE, async (client) => {
    const maestro = await client.query(`select count(*)::int as n from public.ff_catalog_commercial_refs`);
    const published = await client.query(`select count(*)::int as n from public.ff_catalog_commercial_refs where publication_status = 'published'`);
    const hefame = await client.query(`select status, reuse_rights from public.ff_catalog_universal_imports where id = '3e570586-155c-41f5-977c-8fea7126cb02'`);
    const pharmacy = await client.query(`select count(*)::int as n from public.pharmacy_products`);
    const taura = await client.query(`select count(*)::int as n from public.pharmacy_products where pharmacy_id = $1::uuid`, [TAURA]);
    return {
      maestro: maestro.rows[0].n,
      published: published.rows[0].n,
      hefame: hefame.rows[0],
      pharmacy: pharmacy.rows[0].n,
      taura: taura.rows[0].n,
    };
  });
}

const before = await counts();
if (before.maestro !== 46771 || before.published !== 0) {
  throw new Error(`Estado inicial inesperado: ${JSON.stringify(before)}`);
}

const reprocessed = await processDocumentaryChunk(PROFILE, FICTITIOUS);
const fictitious = await withSuperAdmin(PROFILE, async (client) => {
  const session = await client.query(`select status, summary from public.ff_catalog_universal_imports where id = $1::uuid`, [FICTITIOUS]);
  const rows = await client.query(
    `select status, payload->>'cn' as cn, payload->>'name' as name, payload->>'description' as description, medicine_excluded
     from public.ff_catalog_doc_rows where import_id = $1::uuid order by row_index`,
    [FICTITIOUS]
  );
  return { session: session.rows[0], rows: rows.rows };
});

let blockedUnreviewed = false;
try {
  await confirmDocumentaryImport(PROFILE, FICTITIOUS, 'empty');
} catch (error) {
  blockedUnreviewed = /derechos de texto pendientes/.test(String(error instanceof Error ? error.message : error));
}

const csvBytes = readFileSync(resolve('docs/entregas/2026-12-23-importador-ia/catalogo-ficticio.csv'));
const reused = await createDocumentaryImport(PROFILE, {
  sourceName: 'Laboratorio ficticio de prueba',
  providerType: 'laboratory',
  laboratory: 'Lab Ficticio',
  brand: 'MarcaFicticia',
  catalogOn: '2026-12-23',
  edition: '2026-prueba',
  documentType: 'catalog',
  rights: 'unreviewed',
  imageRights: 'unreviewed',
  scope: 'Uso interno del Maestro',
  expiresOn: '',
  fileName: 'catalogo-ficticio.csv',
  fileBytes: csvBytes,
  mimeType: 'text/csv',
  actorName: 'SuperAdmin STAGING',
  maxEur: 0.5,
});

const first = csv('edicion-1.csv', 'CN,EAN,Nombre,Marca,Descripcion\n990002,8410000000993,Crema reversible ficticia,MarcaFicticia,Edicion uno\n');
const created1 = await createDocumentaryImport(PROFILE, {
  sourceName: 'Laboratorio ficticio reversible',
  providerType: 'laboratory',
  laboratory: 'Lab Ficticio Reversible',
  brand: 'MarcaFicticia',
  catalogOn: '2026-12-23',
  edition: '1',
  documentType: 'catalog',
  rights: 'commercial_cleared',
  imageRights: 'unreviewed',
  scope: 'Prueba interna STAGING',
  expiresOn: '',
  fileName: first.name,
  fileBytes: first.bytes,
  mimeType: 'text/csv',
  actorName: 'SuperAdmin STAGING',
  maxEur: 0,
});
await processDocumentaryChunk(PROFILE, created1.id);
const newRow = await withSuperAdmin(PROFILE, async (client) => {
  const rows = await client.query(`select id::text from public.ff_catalog_doc_rows where import_id = $1::uuid and payload->>'cn' = '990002'`, [created1.id]);
  return rows.rows[0]?.id;
});
await reviewDocumentaryRows(PROFILE, created1.id, 'approve', [newRow]);
const confirmed = await confirmDocumentaryImport(PROFILE, created1.id, 'empty');
const afterConfirm = await withSuperAdmin(PROFILE, async (client) => {
  const ref = await client.query(
    `select r.id::text, r.display_name, r.description, r.publication_status, r.validation_status
     from public.ff_catalog_commercial_refs r
     join public.ff_catalog_identifiers i on i.commercial_ref_id = r.id and i.scheme = 'cn'
     where i.value = '990002'`
  );
  return ref.rows[0] ?? null;
});

await withSuperAdmin(PROFILE, async (client) => {
  await client.query(
    `update public.ff_catalog_commercial_refs set description = 'Modificacion posterior de prueba', updated_at = now() where id = $1::uuid`,
    [afterConfirm.id]
  );
  await client.query(
    `insert into public.ff_catalog_field_provenance (commercial_ref_id, field_name, source_code, note)
     values ($1::uuid, 'description', 'manual', 'modificacion posterior a la confirmacion')`,
    [afterConfirm.id]
  );
});
const reverted = await revertDocumentaryImport(PROFILE, created1.id);
const afterRevert = await withSuperAdmin(PROFILE, async (client) => {
  const ref = await client.query(
    `select r.id::text, r.description, r.publication_status
     from public.ff_catalog_commercial_refs r
     join public.ff_catalog_identifiers i on i.commercial_ref_id = r.id and i.scheme = 'cn'
     where i.value = '990002'`
  );
  return ref.rows[0] ?? null;
});

const second = csv('edicion-2.csv', 'CN,EAN,Nombre,Marca,Descripcion\n990002,8410000000993,Crema reversible ficticia,MarcaFicticia,Edicion dos\n');
const created2 = await createDocumentaryImport(PROFILE, {
  sourceName: 'Laboratorio ficticio reversible',
  providerType: 'laboratory',
  laboratory: 'Lab Ficticio Reversible',
  brand: 'MarcaFicticia',
  catalogOn: '2026-12-23',
  edition: '2',
  documentType: 'catalog',
  rights: 'commercial_cleared',
  imageRights: 'unreviewed',
  scope: 'Prueba interna STAGING',
  expiresOn: '',
  fileName: second.name,
  fileBytes: second.bytes,
  mimeType: 'text/csv',
  actorName: 'SuperAdmin STAGING',
  maxEur: 0,
});
await processDocumentaryChunk(PROFILE, created2.id);
const edition2 = await withSuperAdmin(PROFILE, async (client) => {
  const session = await client.query(`select previous_import_id::text, status, summary from public.ff_catalog_universal_imports where id = $1::uuid`, [created2.id]);
  const row = await client.query(`select status, payload->>'cn' as cn from public.ff_catalog_doc_rows where import_id = $1::uuid`, [created2.id]);
  return { session: session.rows[0], row: row.rows[0] };
});

const pharmacy = await withSuperAdmin(PROFILE, async (client) => {
  const preview = await client.query(`select public.ff_catalog_pharmacy_enrich_preview($1::uuid) as result`, [PILOT]);
  const rows = preview.rows[0].result.rows ?? [];
  const target = rows[0];
  if (!target) return { preview: 0 };
  const beforeProduct = await client.query(
    `select name, price, stock, availability_status, is_active, description from public.pharmacy_products where id = $1::uuid and pharmacy_id = $2::uuid`,
    [target.productId, PILOT]
  );
  await client.query(`select public.ff_catalog_pharmacy_enrich_apply($1::uuid, $2::uuid[], $3::text[])`, [
    PILOT,
    [target.productId],
    ['description', 'brand', 'category'],
  ]);
  const afterProduct = await client.query(
    `select name, price, stock, availability_status, is_active, description from public.pharmacy_products where id = $1::uuid and pharmacy_id = $2::uuid`,
    [target.productId, PILOT]
  );
  await client.query(
    `update public.pharmacy_products
        set name = $3, description = $4, price = $5, stock = $6, availability_status = $7, is_active = $8
      where id = $1::uuid and pharmacy_id = $2::uuid`,
    [
      target.productId,
      PILOT,
      beforeProduct.rows[0].name,
      beforeProduct.rows[0].description,
      beforeProduct.rows[0].price,
      beforeProduct.rows[0].stock,
      beforeProduct.rows[0].availability_status,
      beforeProduct.rows[0].is_active,
    ]
  );
  return {
    preview: rows.length,
    priceUnchanged: String(beforeProduct.rows[0].price) === String(afterProduct.rows[0].price),
    stockUnchanged: String(beforeProduct.rows[0].stock) === String(afterProduct.rows[0].stock),
    availabilityUnchanged: beforeProduct.rows[0].availability_status === afterProduct.rows[0].availability_status,
    visibilityUnchanged: beforeProduct.rows[0].is_active === afterProduct.rows[0].is_active,
  };
});

await withSuperAdmin(PROFILE, async (client) => {
  if (afterRevert?.id) {
    await client.query(`delete from public.ff_catalog_media where commercial_ref_id = $1::uuid`, [afterRevert.id]);
    await client.query(`delete from public.ff_catalog_identifiers where commercial_ref_id = $1::uuid`, [afterRevert.id]);
    await client.query(`delete from public.ff_catalog_field_provenance where commercial_ref_id = $1::uuid`, [afterRevert.id]);
    await client.query(`delete from public.ff_catalog_doc_snapshots where commercial_ref_id = $1::uuid`, [afterRevert.id]);
    await client.query(`delete from public.ff_catalog_commercial_refs where id = $1::uuid and publication_status <> 'published'`, [afterRevert.id]);
  }
  await client.query(`update public.ff_catalog_universal_imports set status = 'cancelled' where id in ($1::uuid, $2::uuid)`, [created1.id, created2.id]);
});

const after = await counts();
console.log(JSON.stringify({
  before,
  reprocessed,
  fictitious,
  blockedUnreviewed,
  reused: reused.reused,
  confirmed,
  afterConfirm,
  reverted,
  afterRevert,
  edition2,
  pharmacy,
  after,
}, null, 2));

if (after.maestro !== 46771 || after.published !== 0 || after.hefame.status !== 'analyzed') {
  throw new Error('La prueba no restauró el Maestro o Hefame.');
}
if (fictitious.rows[0]?.name !== 'MODERMA FLEX ABIERTA PLANA MINI OPACA 15-55MM 30U') {
  throw new Error('El reproceso no corrigió el nombre comercial.');
}
if (!blockedUnreviewed) throw new Error('La confirmación con derechos pendientes no quedó bloqueada.');
if (!reused.reused) throw new Error('La importación repetida no reutilizó el archivo idéntico.');
if (afterConfirm?.publication_status === 'published') throw new Error('La confirmación publicó una referencia.');
if (afterRevert?.description !== 'Modificacion posterior de prueba') {
  throw new Error('La reversión perdió una modificación posterior.');
}
if (!pharmacy.priceUnchanged || !pharmacy.stockUnchanged) {
  throw new Error('El enriquecimiento de farmacia alteró precio o stock.');
}
