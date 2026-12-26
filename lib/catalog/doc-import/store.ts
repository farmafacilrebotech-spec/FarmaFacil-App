import { withSuperAdmin } from '../isolated-db.ts';
import { enrichPresentationWithAi, isFictitiousCatalog } from './ai-enrich.ts';
import { catalogAiGate, estimateDocumentaryCost } from './cost.ts';
import { readCatalogAdapterConfig } from '../intelligence/adapter.ts';
import type { RowHistoryEvent } from '../product-sheet.ts';
import { applyRulesToPayload } from '../correction-rules.ts';
import { loadApprovedRules, recordCorrection } from '../correction-store.ts';
import { catalogTreatmentAllowed } from '../universal-import.ts';
import { enrichPresentation, mergeIncompletePayload, payloadFromFields, type EnrichmentMode } from './enrich-fields.ts';
import { fieldValue } from './fields.ts';
import { analyzeCatalogDocument } from './pipeline.ts';
import { normalizeReviewPayload, type ReviewPayload } from './review-board.ts';
import type { ExtractedPresentation, FieldFact, KnownMasterRef } from './types.ts';
import { sha256Hex } from './untrusted.ts';
import type { SpreadsheetLayoutOverride } from './xlsx-layout.ts';

type Queryable = {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; rowCount?: number | null }>;
};

export async function loadKnownMaster(
  client: Queryable,
  cns: string[] = [],
  eans: string[] = [],
  names: string[] = []
): Promise<KnownMasterRef[]> {
  const result = await client.query<KnownMasterRef>(
    `select r.id::text as id,
            r.display_name as name,
            r.brand,
            r.laboratory_name as laboratory,
            r.format_label as format,
            r.description,
            r.regulatory_class as "regulatoryClass",
            r.medicine_id::text as "medicineId",
            r.publication_status as "publicationStatus",
            r.validation_status as "validationStatus",
            cn.value as cn,
            ean.value as ean,
            supplier.value as "supplierRef",
            coalesce((
              select array_agg(distinct p.field_name)
              from public.ff_catalog_field_provenance p
              where p.commercial_ref_id = r.id
                and p.source_code = 'manual'
            ), '{}') as "validatedFields"
     from public.ff_catalog_commercial_refs r
     left join public.ff_catalog_identifiers cn on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
     left join public.ff_catalog_identifiers ean on ean.commercial_ref_id = r.id and ean.scheme = any (array['ean','gtin'])
     left join public.ff_catalog_identifiers supplier on supplier.commercial_ref_id = r.id and supplier.scheme = any (array['manufacturer_ref','distributor_ref','pms_ref'])
     where cn.value = any($1::text[])
        or ean.value = any($2::text[])
        or lower(r.display_name) = any($3::text[])`,
    [cns, eans, names.map((name) => name.toLowerCase())]
  );
  return result.rows;
}

export async function createDocumentaryImport(profileId: string, input: {
  sourceName: string;
  providerType: string;
  laboratory: string;
  brand: string;
  catalogOn: string;
  edition: string;
  documentType: string;
  rights: string;
  imageRights: string;
  scope: string;
  expiresOn: string;
  fileName: string;
  fileBytes: Uint8Array;
  mimeType: string;
  authName?: string;
  authBytes?: Uint8Array;
  authMime?: string;
  zipName?: string;
  zipBytes?: Uint8Array;
  actorName: string;
  maxEur: number | null;
  layout?: SpreadsheetLayoutOverride | null;
  aiAuthorized?: boolean;
}) {
  return withSuperAdmin(profileId, async (client) => {
    const sha = sha256Hex(input.fileBytes);
    const identical = await client.query<{ id: string }>(
      `select id::text from public.ff_catalog_universal_imports
       where import_kind = 'documentary' and file_sha256 = $1 and status not in ('cancelled', 'reverted')
       order by created_at desc limit 1`,
      [sha]
    );
    if (identical.rows[0]) {
      return { id: identical.rows[0].id, reused: true };
    }
    if (input.aiAuthorized && (!catalogTreatmentAllowed(input.rights) || !catalogTreatmentAllowed(input.imageRights))) {
      throw new Error('El tratamiento de este catálogo está denegado. No se autoriza el envío a OpenAI.');
    }
    const previous = await client.query<{ id: string }>(
      `select id::text from public.ff_catalog_universal_imports
       where import_kind = 'documentary'
         and laboratory_name is not distinct from $1
         and document_type is not distinct from $2
         and status in ('analyzed', 'review', 'confirmed', 'reverted')
       order by created_at desc limit 1`,
      [input.laboratory || null, input.documentType || null]
    );
    const inserted = await client.query<{ id: string }>(
      `insert into public.ff_catalog_universal_imports (
         status, source_name, provider_type, catalog_on, origin, reuse_rights, restrictions,
         file_name, sheet_name, headers, mapping, summary, actor_name, created_by,
         import_kind, laboratory_name, brand_name, edition, document_type, image_reuse_rights,
         authorization_scope, authorization_expires_on, file_sha256, previous_import_id,
         ai_processing_authorized, ai_authorized_by, ai_authorized_name, ai_authorized_at
       ) values (
         'uploaded', $1, $2, $3::date, $4, $5, $6,
         $7, null, '[]'::jsonb, $19::jsonb, '{}'::jsonb, $8, $9::uuid,
         'documentary', $10, $11, $12, $13, $14, $15, $16::date, $17, $18::uuid,
         $20, case when $20 then $9::uuid else null end, case when $20 then $8 else null end, case when $20 then now() else null end
       ) returning id::text`,
      [
        input.sourceName,
        input.providerType,
        input.catalogOn || null,
        input.laboratory || input.sourceName,
        input.rights,
        input.scope || null,
        input.fileName,
        input.actorName,
        profileId,
        input.laboratory || null,
        input.brand || null,
        input.edition || null,
        input.documentType || null,
        input.imageRights,
        input.scope || null,
        input.expiresOn || null,
        sha,
        previous.rows[0]?.id ?? null,
        JSON.stringify(input.layout ?? {}),
        Boolean(input.aiAuthorized),
      ]
    );
    const id = inserted.rows[0].id;
    await client.query(
      `insert into public.ff_catalog_doc_files (import_id, role, file_name, mime_type, byte_size, sha256, content)
       values ($1::uuid, 'catalog', $2, $3, $4, $5, $6)`,
      [id, input.fileName, input.mimeType, input.fileBytes.byteLength, sha, Buffer.from(input.fileBytes)]
    );
    if (input.authBytes && input.authName) {
      await client.query(
        `insert into public.ff_catalog_doc_files (import_id, role, file_name, mime_type, byte_size, sha256, content)
         values ($1::uuid, 'authorization', $2, $3, $4, $5, $6)`,
        [id, input.authName, input.authMime ?? 'application/octet-stream', input.authBytes.byteLength, sha256Hex(input.authBytes), Buffer.from(input.authBytes)]
      );
    }
    if (input.zipBytes && input.zipName) {
      await client.query(
        `insert into public.ff_catalog_doc_files (import_id, role, file_name, mime_type, byte_size, sha256, content)
         values ($1::uuid, 'photo_zip', $2, 'application/zip', $3, $4, $5)`,
        [id, input.zipName, input.zipBytes.byteLength, sha256Hex(input.zipBytes), Buffer.from(input.zipBytes)]
      );
    }
    await client.query(
      `insert into public.ff_catalog_doc_jobs (import_id, status, phase, max_eur)
       values ($1::uuid, 'queued', 'queued', $2)`,
      [id, input.maxEur]
    );
    return { id, reused: false };
  });
}

export async function processDocumentaryChunk(profileId: string, importId: string, actorName?: string) {
  return withSuperAdmin(profileId, async (client) => {
    const job = await client.query<{ status: string }>(
      `select status from public.ff_catalog_doc_jobs where import_id = $1::uuid`,
      [importId]
    );
    if (job.rows[0]?.status === 'cancelled') return { status: 'cancelled' };
    await client.query(
      `update public.ff_catalog_doc_jobs set status = 'running', phase = 'extract', updated_at = now() where import_id = $1::uuid`,
      [importId]
    );
    await client.query(
      `update public.ff_catalog_universal_imports set status = 'analyzing' where id = $1::uuid`,
      [importId]
    );
    const files = await client.query<{ role: string; file_name: string; content: Buffer }>(
      `select role, file_name, content from public.ff_catalog_doc_files where import_id = $1::uuid`,
      [importId]
    );
    const stored = await client.query<{
      mapping: SpreadsheetLayoutOverride | null;
      source_name: string;
      file_name: string;
      reuse_rights: string;
      image_reuse_rights: string | null;
      ai_processing_authorized: boolean;
      actor_name: string | null;
    }>(
      `select mapping, source_name, file_name, reuse_rights, image_reuse_rights, ai_processing_authorized, actor_name
         from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    const layout = stored.rows[0]?.mapping && Object.keys(stored.rows[0].mapping).length ? stored.rows[0].mapping : null;
    const mode = (layout?.mode ?? 'conventional') as EnrichmentMode;
    const sourceName = stored.rows[0]?.source_name ?? '';
    const rightsReviewed = stored.rows[0]?.reuse_rights !== 'unreviewed';
    const aiAuthorized = Boolean(stored.rows[0]?.ai_processing_authorized);
    const treatmentAllowed = catalogTreatmentAllowed(stored.rows[0]?.reuse_rights)
      && catalogTreatmentAllowed(stored.rows[0]?.image_reuse_rights);
    const catalog = files.rows.find((file) => file.role === 'catalog');
    const zip = files.rows.find((file) => file.role === 'photo_zip');
    if (!catalog) throw new Error('Falta el documento original.');
    const preview = await analyzeCatalogDocument({
      name: catalog.file_name,
      bytes: catalog.content,
      extraZip: zip ? { name: zip.file_name, bytes: zip.content } : null,
      known: [],
      layout,
    });
    const known = await loadKnownMaster(
      client,
      preview.presentations.map((row) => fieldValue(row.fields, 'cn')).filter((value): value is string => Boolean(value)),
      preview.presentations.map((row) => fieldValue(row.fields, 'ean')).filter((value): value is string => Boolean(value)),
      preview.presentations.map((row) => fieldValue(row.fields, 'nameOriginal')).filter((value): value is string => Boolean(value))
    );
    const analyzed = await analyzeCatalogDocument({
      name: catalog.file_name,
      bytes: catalog.content,
      extraZip: zip ? { name: zip.file_name, bytes: zip.content } : null,
      known,
      layout,
      enrichMode: mode === 'ai' ? 'conventional' : mode,
    });
    const spentRow = await client.query<{ spent: string }>(
      `select coalesce(sum(eur), 0)::text as spent from public.ff_catalog_doc_ai_ledger`
    );
    const aiSpend = await applyAiIfAllowed({
      presentations: analyzed.presentations,
      sourceName,
      fileName: catalog.file_name,
      rightsReviewed,
      aiAuthorized,
      treatmentAllowed,
      mode,
      maxEur: layout?.maxEur ?? null,
      acceptEstimate: Boolean(layout?.acceptEstimate),
      spentEur: Number(spentRow.rows[0]?.spent ?? 0),
    });
    if (aiSpend.fieldsByRow.size) {
      analyzed.presentations = analyzed.presentations.map((row) => ({
        ...row,
        fields: [...row.fields, ...(aiSpend.fieldsByRow.get(row.rowIndex) ?? [])],
      }));
    }

    await client.query(`delete from public.ff_catalog_doc_fields where import_id = $1::uuid`, [importId]);
    await client.query(`delete from public.ff_catalog_doc_images where import_id = $1::uuid`, [importId]);
    await client.query(`delete from public.ff_catalog_doc_rows where import_id = $1::uuid`, [importId]);

    const rules = await loadApprovedRules(client);
    for (const row of analyzed.presentations) {
      const inserted = await client.query<{ id: string }>(
        `insert into public.ff_catalog_doc_rows (
           import_id, row_index, page_label, status, match_kind, match_ref_id,
           medicine_excluded, confidence, payload, issues
         ) values ($1::uuid, $2, $3, $4, $5, $6::uuid, $7, $8, $9::jsonb, $10::jsonb)
         returning id::text`,
        [
          importId,
          row.rowIndex,
          row.locator,
          row.match.status,
          row.match.matchKind,
          row.match.matchId,
          row.match.medicineExcluded,
          row.match.confidence,
          JSON.stringify({
            ...applyRulesToPayload(payloadFromFields(row.fields), row.match.medicineExcluded ? [] : rules),
            changes: row.changes,
          }),
          JSON.stringify(row.match.issues),
        ]
      );
      const rowId = inserted.rows[0].id;
      for (const field of row.fields) {
        const current = row.changes.find((change) => change.field === field.field)?.before ?? null;
        await client.query(
          `insert into public.ff_catalog_doc_fields (
             import_id, row_id, field_name, source_file, source_locator, original_value, proposed_value,
             current_value, extraction_method, origin_kind, confidence, validation_status
           ) values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'proposed')`,
          [
            importId, rowId, field.field, catalog.file_name, field.locator, field.original, field.proposed,
            current, field.method, field.origin, field.confidence,
          ]
        );
      }
    }

    for (const photo of analyzed.photos) {
      const owner = analyzed.presentations.find((row) => row.photos.some((item) => item.fileName === photo.fileName && item.locator === photo.locator));
      const row = owner
        ? await client.query<{ id: string }>(
          `select id::text from public.ff_catalog_doc_rows where import_id = $1::uuid and row_index = $2`,
          [importId, owner.rowIndex]
        )
        : { rows: [] as Array<{ id: string }> };
      await client.query(
        `insert into public.ff_catalog_doc_images (
           import_id, row_id, file_name, mime_type, sha256, width, height, byte_size, image_kind, quality,
           correspondence, selected, content, thumb, mobile, kiosk, sheet, image_role, page_label, crop_confidence, crop_box
         ) values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21::jsonb)`,
        [
          importId,
          row.rows[0]?.id ?? null,
          photo.fileName,
          photo.mimeType,
          photo.sha256,
          photo.width,
          photo.height,
          photo.bytes.byteLength,
          photo.kind,
          photo.quality,
          owner ? 'matched' : (photo.cropConfidence != null && photo.cropConfidence < 0.7 ? 'review' : 'unassigned'),
          Boolean(owner) && photo.quality !== 'low' && !photo.duplicateOf,
          Buffer.from(photo.bytes),
          Buffer.from(photo.thumb),
          Buffer.from(photo.mobile),
          Buffer.from(photo.kiosk),
          Buffer.from(photo.sheet),
          photo.role ?? 'original',
          photo.pageLabel ?? photo.locator,
          photo.cropConfidence ?? null,
          photo.cropBox ? JSON.stringify(photo.cropBox) : null,
        ]
      );
    }

    const estimate = estimateDocumentaryCost({
      pages: analyzed.pages,
      presentations: analyzed.presentations.length,
      scanned: analyzed.scanned,
      allowAi: mode !== 'conventional',
    });
    if (aiSpend.called) {
      await client.query(
        `insert into public.ff_catalog_doc_ai_ledger (
           import_id, purpose, model, input_tokens, output_tokens, eur,
           actor_id, actor_name, source_name, file_name, authorized
         ) values ($1::uuid, 'catalog_master', $2, $3, $4, $5, $6::uuid, $7, $8, $9, $10)`,
        [
          importId, aiSpend.model, aiSpend.inputTokens, aiSpend.outputTokens, aiSpend.eur,
          profileId, actorName ?? stored.rows[0]?.actor_name ?? null, sourceName, catalog.file_name, aiAuthorized,
        ]
      );
    }
    await client.query(
      `update public.ff_catalog_universal_imports
          set status = 'analyzed', summary = $2::jsonb
        where id = $1::uuid`,
      [importId, JSON.stringify({
        ...analyzed.summary,
        scanned: analyzed.scanned,
        pages: analyzed.pages,
        format: analyzed.format,
        enrichmentMode: mode,
        aiCalled: aiSpend.called,
        aiReason: aiSpend.reason,
        spentEur: aiSpend.eur,
      })]
    );
    await client.query(
      `update public.ff_catalog_doc_jobs
          set status = 'completed', phase = 'review', total_units = $2, processed_units = $2,
              estimated_eur = $3, spent_eur = $4, ai_calls = $5, updated_at = now()
        where import_id = $1::uuid`,
      [importId, analyzed.pages, estimate.estimatedEur, aiSpend.eur, aiSpend.calls]
    );
    return { status: 'analyzed', summary: analyzed.summary, ai: aiSpend };
  });
}

export async function enrichDocumentaryImport(profileId: string, importId: string, mode: EnrichmentMode, actorName?: string) {
  return withSuperAdmin(profileId, async (client) => {
    const imported = await client.query<{
      source_name: string;
      file_name: string;
      reuse_rights: string;
      image_reuse_rights: string | null;
      mapping: SpreadsheetLayoutOverride | null;
      ai_processing_authorized: boolean;
      actor_name: string | null;
    }>(
      `select source_name, file_name, reuse_rights, image_reuse_rights, mapping, ai_processing_authorized, actor_name
         from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    const current = imported.rows[0];
    if (!current) throw new Error('Importación no encontrada.');
    const rows = await client.query<{ id: string; row_index: number; page_label: string | null; payload: Record<string, unknown>; review_action: string | null; medicine_excluded: boolean }>(
      `select id::text, row_index, page_label, payload, review_action, medicine_excluded from public.ff_catalog_doc_rows where import_id = $1::uuid order by row_index`,
      [importId]
    );
    let updated = 0;
    let spent = 0;
    let calls = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let reason: string | null = null;
    const spentRow = await client.query<{ spent: string }>(
      `select coalesce(sum(eur), 0)::text as spent from public.ff_catalog_doc_ai_ledger`
    );
    const rules = await loadApprovedRules(client);
    let accumulated = Number(spentRow.rows[0]?.spent ?? 0);
    for (const row of rows.rows) {
      const presentation = presentationFromPayload(row.row_index, row.page_label ?? `fila ${row.row_index + 1}`, row.payload);
      const conventional = payloadFromFields(enrichPresentation(presentation, mode === 'ai' ? 'ai' : 'conventional').fields);
      let proposed: typeof conventional & {
        conventionalCategory: string | null;
        conventionalSubcategory: string | null;
        conventionalFamily: string | null;
        aiCategory?: string | null;
        aiSubcategory?: string | null;
        aiFamily?: string | null;
        classificationDiscrepancy?: boolean;
      } = {
        ...conventional,
        conventionalCategory: conventional.category,
        conventionalSubcategory: conventional.subcategory,
        conventionalFamily: conventional.family,
      };
      if (mode === 'ai') {
        const ai = await enrichPresentationWithAi({
          presentation,
          sourceName: current.source_name,
          fileName: current.file_name,
          rightsReviewed: current.reuse_rights !== 'unreviewed',
          aiAuthorized: Boolean(current.ai_processing_authorized),
          treatmentAllowed: catalogTreatmentAllowed(current.reuse_rights) && catalogTreatmentAllowed(current.image_reuse_rights),
          estimateAccepted: true,
          maxEur: current.mapping?.maxEur ?? 2,
          spentEur: accumulated,
        });
        if (ai.called) accumulated += ai.eur;
        reason = ai.reason;
        if (ai.called) {
          calls += 1;
          spent += ai.eur;
          inputTokens += ai.inputTokens;
          outputTokens += ai.outputTokens;
          const aiPayload = payloadFromFields([...presentation.fields, ...ai.fields]);
          proposed = {
            ...aiPayload,
            conventionalCategory: conventional.category,
            conventionalSubcategory: conventional.subcategory,
            conventionalFamily: conventional.family,
            aiCategory: aiPayload.category,
            aiSubcategory: aiPayload.subcategory,
            aiFamily: aiPayload.family,
            classificationDiscrepancy: Boolean(
              (conventional.category && aiPayload.category && conventional.category !== aiPayload.category)
              || (conventional.subcategory && aiPayload.subcategory && conventional.subcategory !== aiPayload.subcategory)
            ),
          };
        }
      }
      const merged = applyRulesToPayload(
        mergeIncompletePayload(row.payload, proposed as Record<string, unknown>),
        row.medicine_excluded ? [] : rules
      );
      await client.query(
        `update public.ff_catalog_doc_rows set payload = $3::jsonb where import_id = $1::uuid and id = $2::uuid`,
        [importId, row.id, JSON.stringify(merged)]
      );
      updated += 1;
    }
    if (calls) {
      await client.query(
        `insert into public.ff_catalog_doc_ai_ledger (
           import_id, purpose, model, input_tokens, output_tokens, eur,
           actor_id, actor_name, source_name, file_name, authorized
         ) values ($1::uuid, 'catalog_master', $10, $2, $3, $4, $5::uuid, $6, $7, $8, $9)`,
        [importId, inputTokens, outputTokens, spent, profileId, actorName ?? current.actor_name, current.source_name, current.file_name, Boolean(current.ai_processing_authorized), readCatalogAdapterConfig().model]
      );
    }
    return { updated, rows: rows.rows.length, spentEur: spent, calls, reason, fictitious: isFictitiousCatalog(current.source_name, current.file_name) };
  });
}

async function applyAiIfAllowed(input: {
  presentations: Array<ExtractedPresentation>;
  sourceName: string;
  fileName: string;
  rightsReviewed: boolean;
  aiAuthorized: boolean;
  treatmentAllowed: boolean;
  mode: EnrichmentMode;
  maxEur: number | null;
  acceptEstimate: boolean;
  spentEur: number;
}) {
  const fieldsByRow = new Map<number, FieldFact[]>();
  if (input.mode === 'conventional') {
    return { called: false, reason: null as string | null, eur: 0, calls: 0, inputTokens: 0, outputTokens: 0, model: null as string | null, fieldsByRow };
  }
  const estimate = estimateDocumentaryCost({
    pages: 1,
    presentations: input.presentations.length,
    scanned: false,
    allowAi: true,
  });
  const gate = catalogAiGate({
    fictitious: isFictitiousCatalog(input.sourceName, input.fileName),
    rightsReviewed: input.rightsReviewed,
    aiAuthorized: input.aiAuthorized,
    treatmentAllowed: input.treatmentAllowed,
    estimateAccepted: input.acceptEstimate,
    maxEur: input.maxEur,
    estimatedEur: estimate.estimatedEur,
    spentEur: input.spentEur,
  });
  if (!gate.allowed) {
    return { called: false, reason: gate.reason, eur: 0, calls: 0, inputTokens: 0, outputTokens: 0, model: null as string | null, fieldsByRow };
  }
  let eur = 0;
  let calls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let reason: string | null = null;
  for (const presentation of input.presentations) {
    if (input.maxEur != null && input.spentEur + eur >= input.maxEur) {
      reason = 'Se alcanzó el límite máximo de IA.';
      break;
    }
    const ai = await enrichPresentationWithAi({
      presentation,
      sourceName: input.sourceName,
      fileName: input.fileName,
      rightsReviewed: input.rightsReviewed,
      aiAuthorized: input.aiAuthorized,
      treatmentAllowed: input.treatmentAllowed,
      estimateAccepted: input.acceptEstimate,
      maxEur: input.maxEur,
      spentEur: input.spentEur + eur,
    });
    reason = ai.reason;
    if (!ai.called) break;
    calls += 1;
    eur += ai.eur;
    inputTokens += ai.inputTokens;
    outputTokens += ai.outputTokens;
    fieldsByRow.set(presentation.rowIndex, ai.fields);
  }
  return { called: calls > 0, reason, eur, calls, inputTokens, outputTokens, model: readCatalogAdapterConfig().model, fieldsByRow };
}

function presentationFromPayload(rowIndex: number, locator: string, payload: Record<string, unknown>): ExtractedPresentation {
  const fields: FieldFact[] = [];
  const sources = (payload.fieldSources as Record<string, { source?: FieldFact['origin']; method?: FieldFact['method']; confidence?: number; validated?: boolean }> | undefined) ?? {};
  const push = (field: FieldFact['field'], value: unknown, fallbackOrigin: FieldFact['origin'] = 'literal') => {
    if (value == null || String(value).trim() === '') return;
    const source = sources[field] ?? sources[field === 'nameOriginal' ? 'nameNormalized' : field === 'descriptionFull' ? 'descriptionFull' : field];
    fields.push({
      field,
      original: String(value),
      proposed: String(value),
      method: source?.method ?? (fallbackOrigin === 'literal' ? 'spreadsheet' : 'deterministic'),
      origin: source?.source ?? fallbackOrigin,
      confidence: source?.confidence ?? 0.8,
      locator,
      ...(source?.validated ? { validated: true } : {}),
    } as FieldFact);
  };
  push('cn', payload.cn);
  push('ean', payload.ean);
  push('nameOriginal', payload.name);
  push('brand', payload.brand);
  push('laboratory', payload.laboratory);
  push('category', payload.category, 'normalized');
  push('subcategory', payload.subcategory, 'normalized');
  push('descriptionFull', payload.description);
  push('format', payload.format);
  push('supplierRef', payload.supplierRef);
  push('recommendedPrice', payload.recommendedPrice);
  push('purposeHint', payload.purposeHint, 'normalized');
  push('usageHint', payload.usageHint, 'normalized');
  push('synonyms', payload.synonyms, 'normalized');
  push('keywords', payload.keywords, 'normalized');
  push('ingredients', payload.ingredients, 'normalized');
  return { rowIndex, locator, fields, photos: [] };
}

export async function loadDocumentaryBoard(profileId: string, importId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const board = await client.query<{ result: Record<string, unknown> }>(
      `select public.ff_catalog_doc_import_board($1::uuid) as result`,
      [importId]
    );
    const meta = await client.query<{
      actor_name: string | null;
      created_at: string | null;
      confirmed_at: string | null;
      reuse_rights: string;
      image_reuse_rights: string | null;
      laboratory_name: string | null;
      brand_name: string | null;
      source_name: string | null;
      status: string;
      ai_processing_authorized: boolean | null;
      ai_authorized_name: string | null;
      ai_authorized_at: string | null;
    }>(
      `select actor_name, created_at::text, confirmed_at::text, reuse_rights, image_reuse_rights, laboratory_name, brand_name, source_name, status,
              ai_processing_authorized, ai_authorized_name, ai_authorized_at::text
       from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    const rows = await client.query(
      `select id::text, row_index, page_label, status, match_kind, match_ref_id::text, medicine_excluded,
              confidence, payload, issues, review_action
       from public.ff_catalog_doc_rows where import_id = $1::uuid order by row_index`,
      [importId]
    );
    const fields = await client.query(
      `select row_id::text, field_name, source_locator, original_value, proposed_value, current_value,
              extraction_method, origin_kind, confidence, validation_status
       from public.ff_catalog_doc_fields where import_id = $1::uuid order by field_name`,
      [importId]
    );
    const images = await client.query(
      `select id::text, row_id::text, file_name, image_kind, quality, correspondence, selected, withdrawn, sha256
       from public.ff_catalog_doc_images where import_id = $1::uuid`,
      [importId]
    );
    const current = meta.rows[0];
    return {
      board: {
        ...(board.rows[0]?.result ?? {}),
        actorName: current?.actor_name ?? null,
        createdAt: current?.created_at ?? null,
        confirmedAt: current?.confirmed_at ?? null,
        rights: current?.reuse_rights ?? 'unreviewed',
        imageRights: current?.image_reuse_rights ?? 'unreviewed',
        laboratory: current?.laboratory_name ?? null,
        brand: current?.brand_name ?? null,
        sourceName: current?.source_name ?? board.rows[0]?.result?.sourceName ?? null,
        status: current?.status ?? board.rows[0]?.result?.status ?? null,
        aiAuthorized: Boolean(current?.ai_processing_authorized),
        aiAuthorizedName: current?.ai_authorized_name ?? null,
        aiAuthorizedAt: current?.ai_authorized_at ?? null,
      },
      rows: rows.rows.map((row) => ({
        ...row,
        payload: normalizeReviewPayload(((row as { payload?: ReviewPayload }).payload ?? {}) as ReviewPayload),
      })),
      fields: fields.rows,
      images: images.rows,
    };
  });
}

export async function listDocumentaryImports(profileId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query(
      `select id::text, status, source_name, file_name, laboratory_name, edition, created_at, summary
       from public.ff_catalog_universal_imports
       where import_kind = 'documentary'
       order by created_at desc
       limit 20`
    );
    return result.rows;
  });
}

export async function setDocumentaryJobStatus(profileId: string, importId: string, status: 'cancelled' | 'queued' | 'paused') {
  return withSuperAdmin(profileId, async (client) => {
    await client.query(
      `update public.ff_catalog_doc_jobs set status = $2, updated_at = now() where import_id = $1::uuid`,
      [importId, status]
    );
    if (status === 'cancelled') {
      await client.query(`update public.ff_catalog_universal_imports set status = 'cancelled' where id = $1::uuid`, [importId]);
    }
  });
}

export async function reviewDocumentaryRows(profileId: string, importId: string, action: string, rowIds: string[]) {
  return withSuperAdmin(profileId, async (client) => {
    if (action === 'approve_verified' || action === 'approve_valid') {
      const updated = await client.query(
        `update public.ff_catalog_doc_rows
            set review_action = 'approved'
          where import_id = $1::uuid
            and medicine_excluded = false
            and status not in ('conflict', 'duplicate', 'medicine', 'rejected')
            and coalesce(payload->>'name', '') <> ''
            and (
              coalesce(payload->>'cn', '') <> ''
              or coalesce(payload->>'ean', '') <> ''
              or coalesce(payload->>'supplierRef', '') <> ''
            )`,
        [importId]
      );
      return { updated: updated.rowCount ?? 0 };
    }
    if (action === 'undo') {
      if (!rowIds.length) {
        const updated = await client.query(
          `update public.ff_catalog_doc_rows set review_action = null where import_id = $1::uuid`,
          [importId]
        );
        return { updated: updated.rowCount ?? 0 };
      }
      const updated = await client.query(
        `update public.ff_catalog_doc_rows
            set review_action = null
          where import_id = $1::uuid and id = any ($2::uuid[])`,
        [importId, rowIds]
      );
      return { updated: updated.rowCount ?? 0 };
    }
    if (!rowIds.length) return { updated: 0 };
    const next = action === 'reject' ? 'rejected' : 'approved';
    const updated = await client.query(
      `update public.ff_catalog_doc_rows
          set review_action = $3
        where import_id = $1::uuid
          and id = any ($2::uuid[])
          and medicine_excluded = false
          and ($3 <> 'approved' or status not in ('conflict', 'duplicate', 'medicine'))
          and (
            $3 <> 'approved'
            or coalesce(payload->>'name', '') <> ''
          )
          and (
            $3 <> 'approved'
            or coalesce(payload->>'cn', '') <> ''
            or coalesce(payload->>'ean', '') <> ''
            or coalesce(payload->>'supplierRef', '') <> ''
          )`,
      [importId, rowIds, next]
    );
    return { updated: updated.rowCount ?? 0 };
  });
}

export async function updateDocumentaryRow(
  profileId: string,
  importId: string,
  rowId: string,
  patch: Record<string, string>
) {
  return withSuperAdmin(profileId, (client) => saveRowPatch(client, importId, rowId, sanitizePatch(patch)));
}

async function saveRowPatch(client: Queryable, importId: string, rowId: string, clean: Record<string, string>) {
  const current = await client.query<{ payload: Record<string, unknown> }>(
    `select payload from public.ff_catalog_doc_rows where import_id = $1::uuid and id = $2::uuid for update`,
    [importId, rowId]
  );
  if (!current.rows[0]) throw new Error('Referencia no encontrada.');
  const previous = current.rows[0].payload;
  const accepted = clean.classificationAccepted === 'true';
  const sources = { ...((previous.fieldSources as Record<string, Record<string, unknown>> | undefined) ?? {}) };
  for (const key of Object.keys(clean)) {
    const confirmed = accepted && ['category', 'subcategory', 'family'].includes(key);
    if (String(previous[key] ?? '') === clean[key] && !confirmed) continue;
    sources[key] = { ...(sources[key] ?? {}), source: sources[key]?.source ?? 'literal', validated: true, method: sources[key]?.method ?? 'deterministic' };
  }
  const payload: Record<string, unknown> = { ...previous, ...clean, fieldSources: sources };
  await client.query(
    `update public.ff_catalog_doc_rows set payload = $3::jsonb where import_id = $1::uuid and id = $2::uuid`,
    [importId, rowId, JSON.stringify(payload)]
  );
  // Aceptar la propuesta no es una corrección. Solo se registra un cambio manual.
  if (!accepted) await recordCorrection(client, { importId, rowId, previous, next: payload });
  await recordFieldChanges(client, rowId, previous, clean);
}

const HISTORY_FIELDS = new Set(['cn', 'ean', 'supplierRef', 'name', 'brand', 'laboratory', 'format', 'category', 'subcategory', 'family', 'description', 'purposeHint', 'usageHint', 'synonyms', 'keywords', 'ingredients', 'recommendedPrice']);

/** La 194 puede no estar aplicada. En ese caso no hay historial de campos. */
async function rowHistoryInstalled(client: Queryable): Promise<boolean> {
  const result = await client.query<{ ready: boolean }>(
    `select to_regprocedure('public.ff_catalog_row_history_v1(uuid)') is not null as ready`
  );
  return Boolean(result.rows[0]?.ready);
}

async function recordFieldChanges(client: Queryable, rowId: string, previous: Record<string, unknown>, clean: Record<string, string>) {
  const changed = Object.keys(clean).filter((key) => HISTORY_FIELDS.has(key) && String(previous[key] ?? '') !== clean[key]);
  if (!changed.length || !(await rowHistoryInstalled(client))) return;
  for (const key of changed) {
    await client.query('select public.ff_catalog_row_change_v1($1::uuid, $2, $3, $4, $5)', [
      rowId, key, String(previous[key] ?? ''), clean[key], 'Edición manual del SuperAdmin',
    ]);
  }
}

export async function loadRowHistory(profileId: string, rowId: string): Promise<RowHistoryEvent[]> {
  return withSuperAdmin(profileId, async (client) => {
    if (!(await rowHistoryInstalled(client))) return [];
    const result = await client.query<{ history: RowHistoryEvent[] }>(
      'select public.ff_catalog_row_history_v1($1::uuid) as history',
      [rowId]
    );
    return result.rows[0]?.history ?? [];
  });
}

export async function bulkUpdateDocumentaryRows(
  profileId: string,
  importId: string,
  rowIds: string[],
  patch: Record<string, string>
) {
  return withSuperAdmin(profileId, async (client) => {
    if (!rowIds.length) return;
    const clean = sanitizePatch(patch);
    if (!Object.keys(clean).length) return;
    for (const rowId of rowIds) await saveRowPatch(client, importId, rowId, clean);
  });
}

export async function loadDocumentaryImage(profileId: string, importId: string, imageId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ mime_type: string; thumb: Buffer | null; content: Buffer }>(
      `select mime_type, thumb, content
       from public.ff_catalog_doc_images
       where import_id = $1::uuid and id = $2::uuid`,
      [importId, imageId]
    );
    return result.rows[0] ?? null;
  });
}

function sanitizePatch(patch: Record<string, string>) {
  const allowed = ['cn', 'ean', 'supplierRef', 'name', 'brand', 'laboratory', 'format', 'channel', 'category', 'categoryProposal', 'categoryOrigin', 'subcategory', 'family', 'subcategoryProposal', 'familyProposal', 'classificationAccepted', 'description', 'purposeHint', 'usageHint', 'synonyms', 'keywords', 'ingredients', 'recommendedPrice'];
  const clean: Record<string, string> = {};
  for (const key of allowed) {
    if (patch[key] == null) continue;
    clean[key] = String(patch[key]).trim();
  }
  return clean;
}

export async function reviewDocumentaryImage(
  profileId: string,
  importId: string,
  imageId: string,
  action: 'select' | 'withdraw'
) {
  return withSuperAdmin(profileId, async (client) => {
    if (action === 'withdraw') {
      await client.query(
        `update public.ff_catalog_doc_images
            set withdrawn = true, selected = false
          where import_id = $1::uuid and id = $2::uuid`,
        [importId, imageId]
      );
      return;
    }
    await client.query(
      `update public.ff_catalog_doc_images
          set selected = true, withdrawn = false
        where import_id = $1::uuid and id = $2::uuid and quality <> 'low'`,
      [importId, imageId]
    );
  });
}

export type ReuseAuthorization = {
  id: string;
  scopeKind: string;
  scopeValue: string;
  textRights: string;
  imageRights: string;
  publicationAllowed: boolean;
  channels: string[];
  evidenceEmail: string | null;
  evidenceNote: string | null;
  documentFileName: string | null;
  grantedOn: string | null;
  expiresOn: string | null;
  scopeText: string | null;
  applyFuture: boolean;
  revokedAt: string | null;
  actorName: string;
  createdAt: string;
};

export async function listReuseAuthorizations(profileId: string, importId?: string) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<ReuseAuthorization>(
      `select id::text, scope_kind as "scopeKind", scope_value as "scopeValue",
              text_rights as "textRights", image_rights as "imageRights",
              publication_allowed as "publicationAllowed", channels,
              evidence_email as "evidenceEmail", evidence_note as "evidenceNote",
              document_file_name as "documentFileName", granted_on::text as "grantedOn",
              expires_on::text as "expiresOn", scope_text as "scopeText",
              apply_future as "applyFuture", revoked_at::text as "revokedAt",
              actor_name as "actorName", created_at::text as "createdAt"
         from public.ff_catalog_reuse_authorizations
        where ($1::uuid is null or import_id = $1::uuid or apply_future = true)
        order by created_at desc`,
      [importId ?? null]
    );
    return result.rows;
  });
}

export async function createReuseAuthorization(
  profileId: string,
  input: {
    scopeKind: string;
    scopeValue: string;
    importId?: string | null;
    rowId?: string | null;
    textRights: string;
    imageRights: string;
    publicationAllowed: boolean;
    channels: string[];
    evidenceEmail?: string | null;
    evidenceNote?: string | null;
    documentFileName?: string | null;
    documentMime?: string | null;
    documentBytes?: Uint8Array | null;
    grantedOn?: string | null;
    expiresOn?: string | null;
    scopeText?: string | null;
    applyFuture: boolean;
    actorName: string;
  }
) {
  return withSuperAdmin(profileId, async (client) => {
    if (!['laboratory', 'supplier', 'brand', 'catalog', 'product'].includes(input.scopeKind)) {
      throw new Error('El alcance de la autorización no es válido.');
    }
    if (!input.scopeValue.trim()) throw new Error('Indica el laboratorio, proveedor, marca, catálogo o producto.');
    if (input.textRights === 'unreviewed' && input.imageRights === 'unreviewed') {
      throw new Error('Registra al menos una autorización de textos o de imágenes.');
    }
    const inserted = await client.query<{ id: string }>(
      `insert into public.ff_catalog_reuse_authorizations (
         scope_kind, scope_value, import_id, row_id, text_rights, image_rights, publication_allowed,
         channels, evidence_email, evidence_note, document_file_name, document_mime, document_bytes,
         granted_on, expires_on, scope_text, apply_future, actor_name
       ) values (
         $1, $2, $3::uuid, $4::uuid, $5, $6, $7, $8::text[], $9, $10, $11, $12, $13,
         $14::date, $15::date, $16, $17, $18
       ) returning id::text`,
      [
        input.scopeKind,
        input.scopeValue.trim(),
        input.importId ?? null,
        input.rowId ?? null,
        input.textRights,
        input.imageRights,
        input.publicationAllowed,
        input.channels,
        input.evidenceEmail ?? null,
        input.evidenceNote ?? null,
        input.documentFileName ?? null,
        input.documentMime ?? null,
        input.documentBytes ? Buffer.from(input.documentBytes) : null,
        input.grantedOn || null,
        input.expiresOn || null,
        input.scopeText ?? null,
        input.applyFuture,
        input.actorName,
      ]
    );
    return inserted.rows[0].id;
  });
}

export async function revokeReuseAuthorization(profileId: string, authorizationId: string) {
  return withSuperAdmin(profileId, async (client) => {
    await client.query(
      `update public.ff_catalog_reuse_authorizations
          set revoked_at = now()
        where id = $1::uuid and revoked_at is null`,
      [authorizationId]
    );
  });
}

export async function applyReuseAuthorization(profileId: string, importId: string, authorizationId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const auth = await client.query<{
      scope_kind: string;
      scope_value: string;
      text_rights: string;
      image_rights: string;
      expires_on: string | null;
      revoked_at: string | null;
      apply_future: boolean;
      import_id: string | null;
    }>(
      `select scope_kind, scope_value, text_rights, image_rights, expires_on::text, revoked_at::text, apply_future, import_id::text
         from public.ff_catalog_reuse_authorizations where id = $1::uuid`,
      [authorizationId]
    );
    const current = auth.rows[0];
    if (!current || current.revoked_at) throw new Error('La autorización no está vigente.');
    if (current.expires_on && current.expires_on < new Date().toISOString().slice(0, 10)) {
      throw new Error('La autorización está vencida.');
    }
    const session = await client.query<{
      source_name: string;
      laboratory_name: string | null;
      brand_name: string | null;
      file_name: string;
    }>(
      `select source_name, laboratory_name, brand_name, file_name
         from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    const imported = session.rows[0];
    if (!imported) throw new Error('Importación no encontrada.');
    const covers =
      (current.scope_kind === 'catalog' && (current.import_id === importId || current.scope_value === imported.file_name || current.apply_future))
      || (current.scope_kind === 'supplier' && current.scope_value.toLowerCase() === imported.source_name.toLowerCase())
      || (current.scope_kind === 'laboratory' && current.scope_value.toLowerCase() === String(imported.laboratory_name ?? '').toLowerCase())
      || (current.scope_kind === 'brand' && current.scope_value.toLowerCase() === String(imported.brand_name ?? '').toLowerCase())
      || current.scope_kind === 'product';
    if (!covers) throw new Error('Esta autorización no cubre el catálogo abierto.');
    if (current.scope_kind !== 'product') {
      await client.query(
        `update public.ff_catalog_universal_imports
            set reuse_rights = case when $2 <> 'unreviewed' then $2 else reuse_rights end,
                image_reuse_rights = case when $3 <> 'unreviewed' then $3 else image_reuse_rights end
          where id = $1::uuid`,
        [importId, current.text_rights, current.image_rights]
      );
    }
    return { applied: true };
  });
}

export async function authorizeCatalogAiProcessing(profileId: string, importId: string, actorName: string, authorized: boolean) {
  return withSuperAdmin(profileId, async (client) => {
    const current = await client.query<{ reuse_rights: string; image_reuse_rights: string | null; source_name: string }>(
      `select reuse_rights, image_reuse_rights, source_name
         from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    if (!current.rows[0]) throw new Error('Importación no encontrada.');
    if (authorized && (!catalogTreatmentAllowed(current.rows[0].reuse_rights) || !catalogTreatmentAllowed(current.rows[0].image_reuse_rights))) {
      throw new Error('El tratamiento de este catálogo está denegado. No se autoriza el envío a OpenAI.');
    }
    await client.query(
      `update public.ff_catalog_universal_imports
          set ai_processing_authorized = $2,
              ai_authorized_by = case when $2 then $3::uuid else null end,
              ai_authorized_name = case when $2 then $4 else null end,
              ai_authorized_at = case when $2 then now() else null end
        where id = $1::uuid`,
      [importId, authorized, profileId, actorName]
    );
    return { authorized, sourceName: current.rows[0].source_name };
  });
}
