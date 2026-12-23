import { withSuperAdmin } from './isolated-db.ts';
import {
  indexKnown,
  normalizeCommercialName,
  validateUniversalSheet,
  type ColumnMapping,
  type KnownReference,
  type UniversalDecision,
  type UniversalProviderType,
  type UniversalReuseRights,
  type UniversalSummary,
} from './universal-import.ts';
import type { ParsedSpreadsheet } from '../import/spreadsheet.ts';
import { buildXlsx } from '../import/xlsx-sheet.ts';
import {
  IMPORT_PAGE_SIZE,
  reviewPurgeAllowed,
  reviewReportCsv,
  reviewReportMatrix,
  type ImportActivity,
  type ReviewViewRow,
} from './import-session.ts';

export type StoredImport = {
  id: string;
  status: string;
  sourceName: string;
  providerType: string;
  catalogOn: string | null;
  catalogPrecision: string;
  origin: string | null;
  reuseRights: string;
  restrictions: string | null;
  fileName: string;
  sheetName: string | null;
  summary: UniversalSummary;
  result: Record<string, unknown> | null;
  activity: ImportActivity[];
  actorName: string;
  createdAt: string;
  confirmedAt: string | null;
  importKind?: string | null;
};

type Queryable = {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

export async function lookupKnownReferences(
  client: Queryable,
  names: string[],
  cns: string[],
  eans: string[]
): Promise<KnownReference[]> {
  const found = new Map<string, KnownReference>();
  if (cns.length || eans.length) {
    const rows = await client.query<{
      id: string;
      display_name: string;
      regulatory_class: KnownReference['regulatoryClass'];
      cn: string | null;
      ean: string | null;
    }>(
      `select r.id::text, r.display_name, r.regulatory_class,
              cn.value as cn, ean.value as ean
       from public.ff_catalog_commercial_refs r
       left join public.ff_catalog_identifiers cn
         on cn.commercial_ref_id = r.id and cn.scheme = 'cn'
       left join public.ff_catalog_identifiers ean
         on ean.commercial_ref_id = r.id and ean.scheme = any (array['ean', 'gtin'])
       where cn.value = any($1::text[]) or ean.value = any($2::text[])`,
      [cns, eans]
    );
    for (const row of rows.rows) {
      const current = found.get(row.id) ?? {
        id: row.id,
        name: row.display_name,
        regulatoryClass: row.regulatory_class,
        cn: row.cn,
        ean: row.ean,
      };
      current.cn = current.cn ?? row.cn;
      current.ean = current.ean ?? row.ean;
      found.set(row.id, current);
    }
  }
  const wanted = new Set(names.map((name) => name.toLowerCase()).filter(Boolean));
  if (wanted.size) {
    const rows = await client.query<{
      id: string;
      display_name: string;
      regulatory_class: KnownReference['regulatoryClass'];
    }>(
      `select id::text, display_name, regulatory_class
       from public.ff_catalog_commercial_refs
       where lower(display_name) = any($1::text[])`,
      [[...wanted]]
    );
    for (const row of rows.rows) {
      if (found.has(row.id)) continue;
      if (normalizeCommercialName(row.display_name) === '') continue;
      found.set(row.id, {
        id: row.id,
        name: row.display_name,
        regulatoryClass: row.regulatory_class,
      });
    }
  }
  return [...found.values()];
}

export async function validateAndStoreImport(input: {
  profileId: string;
  actorName: string;
  fileName: string;
  sheet: ParsedSpreadsheet;
  sheetName: string;
  mapping: ColumnMapping;
  sourceName: string;
  providerType: UniversalProviderType;
  catalogOn: string | null;
  catalogPrecision: 'day' | 'month' | 'year';
  origin: string;
  reuseRights: UniversalReuseRights;
  restrictions: string;
}): Promise<{ id: string; summary: UniversalSummary; sample: UniversalDecision[] }> {
  return withSuperAdmin(input.profileId, async (client) => {
    const drafts = input.sheet.rows;
    const names: string[] = [];
    const cns: string[] = [];
    const eans: string[] = [];
    const nameIndex = input.mapping.name;
    const cnIndex = input.mapping.nationalCode;
    const sourceIndex = input.mapping.sourceCode;
    const eanIndex = input.mapping.ean;
    for (const row of drafts) {
      const name = nameIndex == null ? '' : String(row[nameIndex] ?? '').trim();
      const cn = cnIndex == null ? '' : String(row[cnIndex] ?? '').trim();
      const source = sourceIndex == null ? '' : String(row[sourceIndex] ?? '').trim();
      const ean = eanIndex == null ? '' : String(row[eanIndex] ?? '').trim();
      if (name) names.push(name);
      if (/^\d{6,7}$/.test(cn)) cns.push(cn);
      if (/^\d{6,7}$/.test(source)) cns.push(source);
      if (/^\d{8}$|^\d{12,14}$/.test(ean)) eans.push(ean);
    }
    const known = await lookupKnownReferences(client, names, cns, eans);
    const validated = validateUniversalSheet(input.sheet, input.mapping, indexKnown(known));
    const created = await client.query<{ id: string }>(
      `insert into public.ff_catalog_universal_imports (
         source_name, provider_type, catalog_on, catalog_precision, origin, reuse_rights, restrictions,
         file_name, sheet_name, headers, mapping, summary, actor_name, created_by
       ) values (
         $1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13, $14::uuid
       ) returning id::text`,
      [
        input.sourceName,
        input.providerType,
        input.catalogOn,
        input.catalogPrecision,
        input.origin || null,
        input.reuseRights,
        input.restrictions || null,
        input.fileName,
        input.sheetName,
        JSON.stringify(input.sheet.headers),
        JSON.stringify(input.mapping),
        JSON.stringify(validated.summary),
        input.actorName,
        input.profileId,
      ]
    );
    const id = created.rows[0].id;
    const payload = validated.decisions.map((row) => ({
      row_index: row.rowIndex,
      decision: row.decision,
      group_key: row.group,
      match_ref_id: row.matchId,
      issues: row.issues,
      source_code: row.payload.sourceCode,
      cn: row.payload.cn,
      ean: row.payload.ean,
      supplier_ref: row.payload.supplierRef,
      display_name: row.payload.name,
      brand: row.payload.brand,
      manufacturer: row.payload.manufacturer,
      laboratory_name: row.payload.laboratory,
      format_label: row.payload.format,
      family_label: row.payload.family,
      subfamily_label: row.payload.subfamily,
      description: row.payload.description,
      declared_class: row.payload.declaredClass,
      price_text: row.payload.terms.priceText,
      stock_text: row.payload.terms.stockText,
      photo_url: row.payload.terms.photoUrl,
    }));
    await client.query(
      `insert into public.ff_catalog_import_review_rows (
         import_id, row_index, decision, group_key, match_ref_id, issues,
         source_code, cn, ean, supplier_ref, display_name, brand, manufacturer, laboratory_name,
         format_label, family_label, subfamily_label, description, declared_class,
         price_text, stock_text, photo_url
       )
       select $1::uuid, x.row_index, x.decision, x.group_key, x.match_ref_id, x.issues,
         x.source_code, x.cn, x.ean, x.supplier_ref, x.display_name, x.brand, x.manufacturer, x.laboratory_name,
         x.format_label, x.family_label, x.subfamily_label, x.description, x.declared_class,
         x.price_text, x.stock_text, x.photo_url
       from jsonb_to_recordset($2::jsonb) as x(
         row_index integer, decision text, group_key text, match_ref_id uuid, issues jsonb,
         source_code text, cn text, ean text, supplier_ref text, display_name text, brand text, manufacturer text,
         laboratory_name text, format_label text, family_label text, subfamily_label text,
         description text, declared_class text, price_text text, stock_text text, photo_url text
       )`,
      [id, JSON.stringify(payload)]
    );
    return { id, summary: validated.summary, sample: validated.decisions.slice(0, 30) };
  });
}

export async function listRecentUniversalImports(profileId: string): Promise<StoredImport[]> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<StoredImport & { source_name: string }>(
      `select id::text as id, status, source_name as "sourceName", provider_type as "providerType",
              catalog_on::text as "catalogOn", catalog_precision as "catalogPrecision", origin,
              reuse_rights as "reuseRights", restrictions,
              file_name as "fileName", sheet_name as "sheetName", summary, result,
              activity, actor_name as "actorName", created_at::text as "createdAt",
              confirmed_at::text as "confirmedAt", import_kind as "importKind"
       from public.ff_catalog_universal_imports
       order by created_at desc
       limit 8`
    );
    return rows.rows;
  });
}

export async function saveImportMapping(input: {
  profileId: string;
  providerName: string;
  providerType: UniversalProviderType;
  mapping: ColumnMapping;
}): Promise<void> {
  await withSuperAdmin(input.profileId, async (client) => {
    const updated = await client.query(
      `update public.ff_catalog_import_mappings
       set mapping = $3::jsonb, updated_at = now()
       where lower(provider_name) = lower($1) and provider_type = $2`,
      [input.providerName, input.providerType, JSON.stringify(input.mapping)]
    );
    if ((updated.rowCount ?? 0) > 0) return;
    await client.query(
      `insert into public.ff_catalog_import_mappings (provider_name, provider_type, mapping)
       values ($1, $2, $3::jsonb)`,
      [input.providerName, input.providerType, JSON.stringify(input.mapping)]
    );
  });
}

export async function listImportMappings(profileId: string): Promise<{
  providerName: string;
  providerType: string;
  mapping: ColumnMapping;
}[]> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<{ providerName: string; providerType: string; mapping: ColumnMapping }>(
      `select provider_name as "providerName", provider_type as "providerType", mapping
       from public.ff_catalog_import_mappings
       order by provider_name`
    );
    return rows.rows;
  });
}

const REVIEW_FROM = `
  from public.ff_catalog_import_review_rows review
  left join public.ff_catalog_commercial_refs official on official.id = review.match_ref_id
  left join lateral (
    select value
    from public.ff_catalog_identifiers
    where commercial_ref_id = official.id and scheme = 'cn'
    order by value
    limit 1
  ) official_cn on true
`;

function reviewSelect(where: string, order: string, paging: string): string {
  return `
    select review.row_index as "rowIndex", review.decision, review.source_code as "sourceCode",
           review.cn, review.ean, review.supplier_ref as "supplierRef",
           coalesce(review.display_name, '') as name, review.laboratory_name as laboratory,
           official.display_name as "officialName", official.regulatory_class as "officialClass",
           official.laboratory_name as "officialLaboratory", official_cn.value as "officialCn",
           coalesce(review.issues, '[]'::jsonb) as issues
    ${REVIEW_FROM}
    where review.import_id = $1::uuid ${where}
    ${order}
    ${paging}
  `;
}

export async function getStoredImport(profileId: string, importId: string): Promise<StoredImport | null> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<StoredImport>(
      `select id::text as id, status, source_name as "sourceName", provider_type as "providerType",
              catalog_on::text as "catalogOn", catalog_precision as "catalogPrecision", origin,
              reuse_rights as "reuseRights", restrictions,
              file_name as "fileName", sheet_name as "sheetName", summary, result,
              activity, actor_name as "actorName", created_at::text as "createdAt",
              confirmed_at::text as "confirmedAt"
       from public.ff_catalog_universal_imports
       where id = $1::uuid`,
      [importId]
    );
    return rows.rows[0] ?? null;
  });
}

export async function loadImportSample(
  profileId: string,
  importId: string
): Promise<UniversalDecision[]> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<{
      row_index: number;
      decision: UniversalDecision['decision'];
      group_key: UniversalDecision['group'];
      match_ref_id: string | null;
      issues: UniversalDecision['issues'];
      source_code: string | null;
      cn: string | null;
      ean: string | null;
      supplier_ref: string | null;
      display_name: string | null;
      brand: string | null;
      manufacturer: string | null;
      laboratory_name: string | null;
      format_label: string | null;
      family_label: string | null;
      subfamily_label: string | null;
      description: string | null;
      declared_class: string | null;
      price_text: string | null;
      stock_text: string | null;
      photo_url: string | null;
    }>(
      `select row_index, decision, group_key, match_ref_id::text, issues, source_code,
              cn, ean, supplier_ref, display_name, brand, manufacturer, laboratory_name,
              format_label, family_label, subfamily_label, description, declared_class,
              price_text, stock_text, photo_url
       from public.ff_catalog_import_review_rows
       where import_id = $1::uuid
       order by row_index
       limit 30`,
      [importId]
    );
    return rows.rows.map((row) => ({
      rowIndex: row.row_index,
      decision: row.decision,
      group: row.group_key,
      matchId: row.match_ref_id,
      issues: row.issues ?? [],
      payload: {
        sourceCode: row.source_code,
        cn: row.cn,
        ean: row.ean,
        supplierRef: row.supplier_ref,
        name: row.display_name ?? '',
        brand: row.brand,
        manufacturer: row.manufacturer,
        laboratory: row.laboratory_name,
        format: row.format_label,
        family: row.family_label,
        subfamily: row.subfamily_label,
        description: row.description,
        declaredClass: row.declared_class,
        terms: { priceText: row.price_text, stockText: row.stock_text, photoUrl: row.photo_url },
      },
    }));
  });
}

const DECISION_FILTERS: Record<string, string[]> = {
  identificador: ['existing_cima', 'existing_accessory', 'identity_pending', 'identity_conflict', 'exact'],
  validada: ['existing_cima', 'existing_accessory'],
  pendiente: ['identity_pending'],
  conflicto: ['identity_conflict', 'conflict'],
  candidata: ['new'],
  medicamento: ['existing_cima'],
  accesorio: ['existing_accessory'],
  declarada: ['declared_parapharmacy'],
  duplicada: ['duplicate'],
  rechazada: ['rejected'],
  clasificacion: ['new', 'declared_parapharmacy'],
};

const SORTS: Record<string, string> = {
  fila: 'review.row_index',
  nombre: 'review.display_name',
  decision: 'review.decision',
  codigo: 'review.cn',
};

export async function listImportReview(input: {
  profileId: string;
  importId: string;
  decision: string;
  query: string;
  sort: string;
  direction: 'asc' | 'desc';
  page: number;
}): Promise<{ total: number; rows: ReviewViewRow[] }> {
  return withSuperAdmin(input.profileId, async (client) => {
    const filters: string[] = [];
    const params: unknown[] = [input.importId];
    if (input.decision) {
      const group = DECISION_FILTERS[input.decision];
      params.push(group ?? [input.decision]);
      filters.push(`and review.decision = any($${params.length}::text[])`);
    }
    const needle = input.query.trim();
    if (needle) {
      params.push(`%${needle.replace(/[%_]/g, '')}%`);
      filters.push(`and (
        review.display_name ilike $${params.length}
        or review.cn ilike $${params.length}
        or review.source_code ilike $${params.length}
        or review.supplier_ref ilike $${params.length}
        or official.display_name ilike $${params.length}
      )`);
    }
    const where = filters.join('\n');
    const counted = await client.query<{ total: number }>(
      `select count(*)::int as total ${REVIEW_FROM} where review.import_id = $1::uuid ${where}`,
      params
    );
    const column = SORTS[input.sort] ?? SORTS.fila;
    const direction = input.direction === 'desc' ? 'desc' : 'asc';
    const page = Math.max(1, input.page);
    params.push(IMPORT_PAGE_SIZE, (page - 1) * IMPORT_PAGE_SIZE);
    const rows = await client.query<ReviewViewRow>(
      reviewSelect(where, `order by ${column} ${direction}, review.row_index`, `limit $${params.length - 1} offset $${params.length}`),
      params
    );
    return { total: counted.rows[0]?.total ?? 0, rows: rows.rows };
  });
}

async function loadReportRows(profileId: string, importId: string): Promise<ReviewViewRow[]> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<ReviewViewRow>(
      reviewSelect('', 'order by review.row_index', ''),
      [importId]
    );
    return rows.rows;
  });
}

export async function importReportCsv(profileId: string, importId: string): Promise<string> {
  return reviewReportCsv(await loadReportRows(profileId, importId));
}

export async function importReportXlsx(profileId: string, importId: string): Promise<Buffer> {
  return buildXlsx(reviewReportMatrix(await loadReportRows(profileId, importId)));
}

export async function appendImportActivity(input: {
  profileId: string;
  importId: string;
  action: string;
  actorName: string;
}): Promise<void> {
  await withSuperAdmin(input.profileId, async (client) => {
    await client.query(
      `update public.ff_catalog_universal_imports
       set activity = coalesce(activity, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
         'at', to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI'),
         'action', $2::text,
         'actor', $3::text
       ))
       where id = $1::uuid`,
      [input.importId, input.action, input.actorName]
    );
  });
}

export async function finishStoredAnalysis(profileId: string, importId: string, actorName: string): Promise<void> {
  await withSuperAdmin(profileId, async (client) => {
    const updated = await client.query(
      `update public.ff_catalog_universal_imports
       set status = 'analyzed'
       where id = $1::uuid and status = 'validated'`,
      [importId]
    );
    if ((updated.rowCount ?? 0) === 0) {
      throw new Error('catalog_import_not_finishable');
    }
    await client.query(
      `update public.ff_catalog_universal_imports
       set activity = coalesce(activity, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
         'at', to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI'),
         'action', 'analysis_finished',
         'actor', $2::text
       ))
       where id = $1::uuid`,
      [importId, actorName]
    );
  });
}

export async function purgeStoredReview(profileId: string, importId: string, actorName: string): Promise<void> {
  await withSuperAdmin(profileId, async (client) => {
    const header = await client.query<{ status: string; source_name: string }>(
      `select status, source_name from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    const row = header.rows[0];
    if (!row || !reviewPurgeAllowed({ status: row.status, sourceName: row.source_name })) {
      throw new Error('catalog_import_review_kept');
    }
    await client.query(
      `delete from public.ff_catalog_import_review_rows where import_id = $1::uuid`,
      [importId]
    );
    await client.query(
      `update public.ff_catalog_universal_imports
       set activity = coalesce(activity, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
         'at', to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD HH24:MI'),
         'action', 'review_purged',
         'actor', $2::text
       ))
       where id = $1::uuid`,
      [importId, actorName]
    );
  });
}

export async function confirmStoredImport(input: {
  profileId: string;
  importId: string;
  groups: string[];
  approvedRows: number[];
  rejectedRows: number[];
}): Promise<Record<string, unknown>> {
  return withSuperAdmin(input.profileId, async (client) => {
    const result = await client.query<{ result: Record<string, unknown> }>(
      `select public.ff_catalog_confirm_universal_import($1::uuid, $2::text[], $3::integer[], $4::integer[]) as result`,
      [input.importId, input.groups, input.approvedRows, input.rejectedRows]
    );
    return result.rows[0].result;
  });
}

export async function cancelStoredImport(profileId: string, importId: string): Promise<void> {
  await withSuperAdmin(profileId, async (client) => {
    await client.query(`select public.ff_catalog_cancel_universal_import($1::uuid)`, [importId]);
  });
}
