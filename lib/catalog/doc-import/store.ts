import { withSuperAdmin } from '../isolated-db.ts';
import { estimateDocumentaryCost } from './cost.ts';
import { fieldValue } from './fields.ts';
import { analyzeCatalogDocument } from './pipeline.ts';
import type { KnownMasterRef } from './types.ts';
import { sha256Hex } from './untrusted.ts';

type Queryable = {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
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
         authorization_scope, authorization_expires_on, file_sha256, previous_import_id
       ) values (
         'uploaded', $1, $2, $3::date, $4, $5, $6,
         $7, null, '[]'::jsonb, '{}'::jsonb, '{}'::jsonb, $8, $9::uuid,
         'documentary', $10, $11, $12, $13, $14, $15, $16::date, $17, $18::uuid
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

export async function processDocumentaryChunk(profileId: string, importId: string) {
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
    const catalog = files.rows.find((file) => file.role === 'catalog');
    const zip = files.rows.find((file) => file.role === 'photo_zip');
    if (!catalog) throw new Error('Falta el documento original.');
    const preview = await analyzeCatalogDocument({
      name: catalog.file_name,
      bytes: catalog.content,
      extraZip: zip ? { name: zip.file_name, bytes: zip.content } : null,
      known: [],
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
    });

    await client.query(`delete from public.ff_catalog_doc_fields where import_id = $1::uuid`, [importId]);
    await client.query(`delete from public.ff_catalog_doc_images where import_id = $1::uuid`, [importId]);
    await client.query(`delete from public.ff_catalog_doc_rows where import_id = $1::uuid`, [importId]);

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
            cn: fieldValue(row.fields, 'cn'),
            ean: fieldValue(row.fields, 'ean'),
            name: fieldValue(row.fields, 'nameOriginal'),
            brand: fieldValue(row.fields, 'brand'),
            laboratory: fieldValue(row.fields, 'laboratory'),
            category: fieldValue(row.fields, 'category'),
            description: fieldValue(row.fields, 'descriptionFull') ?? fieldValue(row.fields, 'descriptionShort'),
            supplierRef: fieldValue(row.fields, 'supplierRef'),
            recommendedPrice: fieldValue(row.fields, 'recommendedPrice'),
            purposeHint: fieldValue(row.fields, 'purposeHint'),
            usageHint: fieldValue(row.fields, 'usageHint'),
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
          Boolean(owner) && photo.quality !== 'low' && !photo.duplicateOf && photo.role !== 'original',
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
      allowAi: false,
    });
    await client.query(
      `update public.ff_catalog_universal_imports
          set status = 'analyzed', summary = $2::jsonb
        where id = $1::uuid`,
      [importId, JSON.stringify({ ...analyzed.summary, scanned: analyzed.scanned, pages: analyzed.pages, format: analyzed.format })]
    );
    await client.query(
      `update public.ff_catalog_doc_jobs
          set status = 'completed', phase = 'review', total_units = $2, processed_units = $2,
              estimated_eur = $3, spent_eur = 0, updated_at = now()
        where import_id = $1::uuid`,
      [importId, analyzed.pages, estimate.estimatedEur]
    );
    return { status: 'analyzed', summary: analyzed.summary };
  });
}

export async function loadDocumentaryBoard(profileId: string, importId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const board = await client.query<{ result: Record<string, unknown> }>(
      `select public.ff_catalog_doc_import_board($1::uuid) as result`,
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
    return { board: board.rows[0]?.result ?? null, rows: rows.rows, fields: fields.rows, images: images.rows };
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
    if (action === 'approve_verified') {
      await client.query(
        `update public.ff_catalog_doc_rows
            set review_action = 'approved'
          where import_id = $1::uuid
            and status in ('existing', 'enriched')
            and match_kind in ('cn', 'ean')
            and medicine_excluded = false`,
        [importId]
      );
      return;
    }
    if (!rowIds.length) return;
    const next = action === 'reject' ? 'rejected' : 'approved';
    await client.query(
      `update public.ff_catalog_doc_rows
          set review_action = $3
        where import_id = $1::uuid
          and id = any ($2::uuid[])
          and medicine_excluded = false
          and ($3 <> 'approved' or status not in ('conflict', 'duplicate', 'medicine'))`,
      [importId, rowIds, next]
    );
  });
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
