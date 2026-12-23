/**
 * Reprocesa la importación Dermmia existente en STAGING.
 * No llama a IA, no aprueba, no incorpora al Maestro y no crea duplicados.
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';

import { enrichPresentation, mergeIncompletePayload, payloadFromFields, snapshotOriginal } from '../../lib/catalog/doc-import/enrich-fields.ts';
import { classifyProductSemantics } from '../../lib/catalog/semantic-classify.ts';
import { buildSearchLexicon, joinTagList } from '../../lib/catalog/search-lexicon.ts';
import { normalizePresentationFormat } from '../../lib/catalog/presentation-format.ts';

const IMPORT_ID = '48142b0d-062d-48a6-9c48-9874d05ec192';
const url = readFileSync('/tmp/ff-staging-db-url', 'utf8').trim();
if (!url.includes('dazfdcjscnpfvhcyjddt')) {
  throw new Error('Este reproceso solo puede ejecutarse contra STAGING.');
}

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  const imported = await client.query(
    `select id, status, source_name, file_name from public.ff_catalog_universal_imports where id = $1::uuid`,
    [IMPORT_ID]
  );
  if (!imported.rows[0] || imported.rows[0].source_name !== 'Dermmia') {
    throw new Error('No está la importación Dermmia esperada.');
  }

  const before = await client.query(
    `select count(*)::int as n,
            count(*) filter (where review_action = 'approved')::int as approved
       from public.ff_catalog_doc_rows where import_id = $1::uuid`,
    [IMPORT_ID]
  );
  if (before.rows[0].n !== 31) throw new Error(`Se esperaban 31 filas y hay ${before.rows[0].n}.`);
  if (before.rows[0].approved !== 0) throw new Error('Hay filas aprobadas; el reproceso se detiene.');

  const rows = await client.query(
    `select id::text, row_index, page_label, payload
       from public.ff_catalog_doc_rows
      where import_id = $1::uuid
      order by row_index`,
    [IMPORT_ID]
  );

  const table = [];
  for (const row of rows.rows) {
    const payload = row.payload ?? {};
    const originalSnapshot = payload.originalSnapshot ?? snapshotOriginal(payload);
    const fields = [];
    const push = (field, value, origin = 'literal') => {
      if (value == null || String(value).trim() === '') return;
      const source = payload.fieldSources?.[field] ?? {};
      fields.push({
        field,
        original: String(value),
        proposed: String(value),
        method: source.method ?? 'spreadsheet',
        origin: source.source ?? origin,
        confidence: source.confidence ?? 0.8,
        locator: row.page_label ?? `fila ${row.row_index + 1}`,
        validated: Boolean(source.validated),
      });
    };
    push('nameOriginal', payload.name);
    push('brand', payload.brand);
    push('format', payload.format);
    push('descriptionFull', payload.description);
    push('category', payload.category, 'normalized');
    push('subcategory', payload.subcategory, 'normalized');
    push('synonyms', payload.synonyms, 'normalized');
    push('keywords', payload.keywords, 'normalized');
    push('purposeHint', payload.purposeHint, 'normalized');
    push('usageHint', payload.usageHint, 'normalized');
    push('ingredients', payload.ingredients, 'normalized');
    push('supplierRef', payload.supplierRef);
    push('recommendedPrice', payload.recommendedPrice);

    const enriched = enrichPresentation({
      rowIndex: row.row_index,
      locator: row.page_label ?? `fila ${row.row_index + 1}`,
      fields,
      photos: [],
    }, 'conventional');
    const proposed = payloadFromFields(enriched.fields);
    const classified = classifyProductSemantics({
      name: payload.name,
      brand: payload.brand,
      format: payload.format,
      description: payload.description,
      purpose: payload.purposeHint,
    });
    const lexicon = buildSearchLexicon({
      name: payload.name,
      brand: payload.brand,
      format: normalizePresentationFormat(payload.format) ?? payload.format,
      description: payload.description,
      purpose: payload.purposeHint,
      ingredients: payload.ingredients,
    });
    const merged = mergeIncompletePayload(
      { ...payload, originalSnapshot },
      {
        ...proposed,
        format: normalizePresentationFormat(payload.format) ?? payload.format,
        category: classified.category,
        subcategory: classified.subcategory,
        family: classified.family,
        categoryProposal: classified.category,
        subcategoryProposal: classified.subcategory,
        familyProposal: classified.family,
        categoryOrigin: classified.origin,
        synonyms: joinTagList(lexicon.synonyms),
        keywords: joinTagList(lexicon.searchTerms),
        originalSnapshot,
      }
    );
    merged.originalSnapshot = originalSnapshot;
    await client.query(
      `update public.ff_catalog_doc_rows
          set payload = $3::jsonb
        where import_id = $1::uuid and id = $2::uuid`,
      [IMPORT_ID, row.id, JSON.stringify(merged)]
    );
    table.push({
      supplierRef: payload.supplierRef,
      name: payload.name,
      currentCategory: originalSnapshot.category,
      proposedCategory: merged.category,
      proposedSubcategory: merged.subcategory,
      family: merged.family,
      issue: originalSnapshot.category && originalSnapshot.category !== merged.category
        ? `Categoría anterior incorrecta: ${originalSnapshot.category}${originalSnapshot.subcategory ? ` / ${originalSnapshot.subcategory}` : ''}`
        : (!originalSnapshot.category ? 'Sin categoría previa' : 'Clasificación revisada'),
      origin: classified.origin,
      confidence: classified.confidence,
    });
  }

  const after = await client.query(
    `select count(*)::int as n,
            count(*) filter (where review_action = 'approved')::int as approved,
            count(*) filter (where payload->>'category' = 'Descanso y bienestar')::int as rest
       from public.ff_catalog_doc_rows where import_id = $1::uuid`,
    [IMPORT_ID]
  );
  const others = await client.query(
    `select source_name, count(*)::int as n
       from public.ff_catalog_universal_imports i
       join public.ff_catalog_doc_rows r on r.import_id = i.id
      where i.source_name in ('Sweet by Asun Arias', 'Sweet y Olyvia', 'Hefame')
         or i.file_name ilike '%hefame%'
         or i.source_name ilike '%sweet%'
      group by 1`
  );
  console.log(JSON.stringify({ before: before.rows[0], after: after.rows[0], others: others.rows, table }, null, 2));
} finally {
  await client.end();
}
