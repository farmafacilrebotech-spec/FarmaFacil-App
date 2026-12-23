import { withSuperAdmin } from '../isolated-db.ts';

type Queryable = {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; rowCount?: number | null }>;
};

export async function confirmDocumentaryImport(profileId: string, importId: string, mode: 'all' | 'empty' | 'photos' | 'descriptions') {
  return withSuperAdmin(profileId, async (client) => {
    const session = await client.query<{
      status: string;
      reuse_rights: string;
      image_reuse_rights: string | null;
      authorization_expires_on: string | null;
      source_name: string;
    }>(
      `select status, reuse_rights, image_reuse_rights, authorization_expires_on::text, source_name
       from public.ff_catalog_universal_imports where id = $1::uuid and import_kind = 'documentary'`,
      [importId]
    );
    const current = session.rows[0];
    if (!current) throw new Error('Importación no encontrada.');
    if (current.status !== 'analyzed' && current.status !== 'review') {
      throw new Error('Solo se confirma una importación analizada.');
    }
    if (current.source_name.toLowerCase().includes('hefame')) {
      throw new Error('La importación histórica de Hefame no se confirma.');
    }
    const textAllowed = current.reuse_rights === 'commercial_cleared'
      || current.reuse_rights === 'tenant_owned'
      || current.reuse_rights === 'internal_only_attribution_required';
    if (!textAllowed) {
      throw new Error('No se incorpora contenido de texto sin autorización de uso interno.');
    }

    const rows = await client.query<{
      id: string;
      status: string;
      match_ref_id: string | null;
      medicine_excluded: boolean;
      payload: {
        cn?: string;
        ean?: string;
        name?: string;
        brand?: string;
        laboratory?: string;
        description?: string;
        supplierRef?: string;
        recommendedPrice?: string;
        category?: string;
        purposeHint?: string;
        usageHint?: string;
        synonyms?: string;
        keywords?: string;
        subcategory?: string;
        family?: string;
        format?: string;
      };
      review_action: string | null;
    }>(
      `select id::text, status, match_ref_id::text, medicine_excluded, payload, review_action
       from public.ff_catalog_doc_rows where import_id = $1::uuid`,
      [importId]
    );

    let created = 0;
    let updated = 0;
    for (const row of rows.rows) {
      if (row.medicine_excluded) continue;
      if (row.status === 'conflict' || row.status === 'duplicate' || row.status === 'rejected' || row.status === 'medicine') continue;
      if (row.status === 'review' && row.review_action !== 'approved') continue;
      if (row.review_action === 'reject') continue;
      const approved = row.review_action === 'approved' || row.status === 'approved';
      if (!approved) continue;

      if (row.status === 'new' || (!row.match_ref_id && (row.payload.cn || row.payload.supplierRef))) {
        if (!row.payload.name) continue;
        if (!row.payload.cn && !row.payload.supplierRef) continue;
        const inserted = await client.query<{ id: string }>(
          `insert into public.ff_catalog_commercial_refs (
             display_name, brand, laboratory_name, description, regulatory_class,
             validation_status, publication_status, origin_supplier, text_reuse_rights, image_reuse_rights
           ) values ($1, $2, $3, $4, 'UNKNOWN', 'pending', 'internal', $5, $6, $7)
           returning id::text`,
          [
            row.payload.name,
            row.payload.brand ?? null,
            row.payload.laboratory ?? null,
            mode === 'photos' ? null : row.payload.description ?? null,
            current.source_name,
            current.reuse_rights,
            current.image_reuse_rights,
          ]
        );
        const refId = inserted.rows[0].id;
        const source = await client.query<{ id: string }>(
          `select id::text from public.ff_catalog_sources where code in ('laboratory', 'excel', 'distributor') order by case code when 'laboratory' then 0 when 'excel' then 1 else 2 end limit 1`
        );
        const sourceId = source.rows[0]?.id;
        if (!sourceId) throw new Error('No hay fuente de catálogo para registrar identificadores.');
        if (row.payload.cn) {
          await client.query(
            `insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
             values ($1::uuid, 'cn', $2, $3::uuid)`,
            [refId, row.payload.cn, sourceId]
          );
        } else if (row.payload.supplierRef) {
          await client.query(
            `insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, issuer, source_id)
             values ($1::uuid, 'distributor_ref', $2, $3, $4::uuid)`,
            [refId, row.payload.supplierRef, current.source_name, sourceId]
          );
        }
        if (row.payload.ean) {
          await client.query(
            `insert into public.ff_catalog_identifiers (commercial_ref_id, scheme, value, source_id)
             values ($1::uuid, 'ean', $2, $3::uuid)`,
            [refId, row.payload.ean, sourceId]
          );
        }
        await storeRecommendedPrice(client, refId, row.payload.recommendedPrice, current.source_name);
        await storeSearchLexicon(client, refId, row.payload);
        await snapshot(client, importId, refId, true, {}, { display_name: row.payload.name });
        await attachPhotos(client, importId, row.id, refId, current);
        created += 1;
        continue;
      }

      if (row.match_ref_id && row.payload.cn) {
        const existingCn = await client.query<{ value: string }>(
          `select value from public.ff_catalog_identifiers where commercial_ref_id = $1::uuid and scheme = 'cn'`,
          [row.match_ref_id]
        );
        if (!existingCn.rows[0]) {
          await client.query(`select public.ff_catalog_merge_cn_into_supplier_ref($1::uuid, $2, $3)`, [
            row.match_ref_id,
            row.payload.cn,
            row.payload.ean ?? null,
          ]);
        }
      }

      if (!row.match_ref_id) continue;
      const before = await client.query<Record<string, unknown>>(
        `select display_name, brand, laboratory_name, description, format_label, family_label
         from public.ff_catalog_commercial_refs where id = $1::uuid`,
        [row.match_ref_id]
      );
      const state = before.rows[0] ?? {};
      if (mode !== 'photos') {
        await client.query(
          `update public.ff_catalog_commercial_refs set
             display_name = case when $2 in ('all', 'empty') and coalesce(display_name, '') = '' then coalesce($3, display_name) else display_name end,
             brand = case when $2 in ('all', 'empty') and coalesce(brand, '') = '' then coalesce($4, brand) else brand end,
             laboratory_name = case when $2 in ('all', 'empty') and coalesce(laboratory_name, '') = '' then coalesce($5, laboratory_name) else laboratory_name end,
             description = case when $2 in ('all', 'empty', 'descriptions') and coalesce(description, '') = '' then coalesce($6, description) else description end,
             updated_at = now()
           where id = $1::uuid
             and publication_status <> 'published'`,
          [row.match_ref_id, mode, row.payload.name ?? null, row.payload.brand ?? null, row.payload.laboratory ?? null, row.payload.description ?? null]
        );
      }
      if (mode !== 'descriptions') {
        await attachPhotos(client, importId, row.id, row.match_ref_id, current);
      }
      await storeRecommendedPrice(client, row.match_ref_id, row.payload.recommendedPrice, current.source_name);
      await storeSearchLexicon(client, row.match_ref_id, row.payload);
      const after = await client.query<Record<string, unknown>>(
        `select display_name, brand, laboratory_name, description, format_label, family_label
         from public.ff_catalog_commercial_refs where id = $1::uuid`,
        [row.match_ref_id]
      );
      await snapshot(client, importId, row.match_ref_id, false, state, after.rows[0] ?? {});
      await client.query(
        `insert into public.ff_catalog_field_provenance (commercial_ref_id, field_name, source_code, import_id, note)
         values ($1::uuid, 'documentary_import', 'documentary', $2::uuid, $3)`,
        [row.match_ref_id, importId, mode]
      );
      updated += 1;
    }

    await client.query(
      `update public.ff_catalog_universal_imports
          set status = 'confirmed', confirmed_at = now(), confirmed_by = $2::uuid,
              result = $3::jsonb
        where id = $1::uuid`,
      [importId, profileId, JSON.stringify({ created, updated, published: 0 })]
    );
    return { created, updated, published: 0 };
  });
}

export async function revertDocumentaryImport(profileId: string, importId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const session = await client.query<{ status: string }>(
      `select status from public.ff_catalog_universal_imports where id = $1::uuid`,
      [importId]
    );
    if (session.rows[0]?.status !== 'confirmed') throw new Error('Solo se revierte una importación confirmada.');
    const snaps = await client.query<{
      commercial_ref_id: string;
      created_ref: boolean;
      before_state: Record<string, unknown>;
      after_state: Record<string, unknown>;
    }>(
      `select commercial_ref_id::text, created_ref, before_state, after_state
       from public.ff_catalog_doc_snapshots where import_id = $1::uuid`,
      [importId]
    );
    let restored = 0;
    for (const snap of snaps.rows) {
      const current = await client.query<Record<string, unknown>>(
        `select display_name, brand, laboratory_name, description from public.ff_catalog_commercial_refs where id = $1::uuid`,
        [snap.commercial_ref_id]
      );
      const now = current.rows[0];
      if (!now) continue;
      if (snap.created_ref) {
        const later = await client.query<{ n: string }>(
          `select count(*)::text as n from public.ff_catalog_field_provenance
           where commercial_ref_id = $1::uuid and import_id is distinct from $2::uuid and observed_at > (
             select confirmed_at from public.ff_catalog_universal_imports where id = $2::uuid
           )`,
          [snap.commercial_ref_id, importId]
        );
        if (Number(later.rows[0]?.n ?? 0) === 0) {
          await client.query(`delete from public.ff_catalog_identifiers where commercial_ref_id = $1::uuid`, [snap.commercial_ref_id]);
          await client.query(`delete from public.ff_catalog_media where commercial_ref_id = $1::uuid`, [snap.commercial_ref_id]);
          await client.query(`delete from public.ff_catalog_commercial_refs where id = $1::uuid and publication_status <> 'published'`, [snap.commercial_ref_id]);
          restored += 1;
        }
        continue;
      }
      const after = snap.after_state;
      const unchangedSinceConfirm =
        now.display_name === after.display_name
        && now.brand === after.brand
        && now.laboratory_name === after.laboratory_name
        && now.description === after.description;
      if (!unchangedSinceConfirm) continue;
      await client.query(
        `update public.ff_catalog_commercial_refs
            set display_name = $2, brand = $3, laboratory_name = $4, description = $5, updated_at = now()
          where id = $1::uuid`,
        [
          snap.commercial_ref_id,
          snap.before_state.display_name ?? now.display_name,
          snap.before_state.brand ?? null,
          snap.before_state.laboratory_name ?? null,
          snap.before_state.description ?? null,
        ]
      );
      restored += 1;
    }
    await client.query(
      `update public.ff_catalog_universal_imports set status = 'reverted' where id = $1::uuid`,
      [importId]
    );
    return { restored };
  });
}

function splitStoredTags(value: string | undefined): string[] {
  return [...new Set(String(value ?? '').split(/[,;|]/).map((item) => item.trim()).filter(Boolean))];
}

async function storeSearchLexicon(
  client: Queryable,
  refId: string,
  payload: { synonyms?: string; keywords?: string; category?: string; subcategory?: string; family?: string; format?: string }
) {
  const synonyms = splitStoredTags(payload.synonyms);
  const tags = splitStoredTags(payload.keywords);
  if (!synonyms.length && !tags.length && !payload.category && !payload.family) return;
  await client.query(
    `update public.ff_catalog_commercial_refs set
       synonyms = case when coalesce(array_length(synonyms, 1), 0) = 0 then $2::text[] else synonyms end,
       search_tags = case when coalesce(array_length(search_tags, 1), 0) = 0 then $3::text[] else search_tags end,
       family_label = coalesce(nullif(family_label, ''), $4),
       subfamily_label = coalesce(nullif(subfamily_label, ''), $5),
       format_label = coalesce(nullif(format_label, ''), $6),
       updated_at = now()
     where id = $1::uuid
       and publication_status <> 'published'`,
    [refId, synonyms, tags, payload.category ?? payload.family ?? null, payload.subcategory ?? null, payload.format ?? null]
  );
}

async function storeRecommendedPrice(
  client: Queryable,
  refId: string,
  amount: string | undefined,
  sourceName: string
) {
  if (!amount) return;
  await client.query(
    `insert into public.ff_catalog_recommended_prices (
       commercial_ref_id, amount, currency, price_kind, source_code, provenance
     ) values ($1::uuid, $2::numeric, 'EUR', 'manufacturer_pvpr', 'documentary', $3)
     on conflict (commercial_ref_id, observed_on, source_code) do nothing`,
    [refId, amount, sourceName]
  );
}

async function snapshot(
  client: Queryable,
  importId: string,
  refId: string,
  created: boolean,
  before: Record<string, unknown>,
  after: Record<string, unknown>
) {
  await client.query(
    `insert into public.ff_catalog_doc_snapshots (import_id, commercial_ref_id, created_ref, before_state, after_state)
     values ($1::uuid, $2::uuid, $3, $4::jsonb, $5::jsonb)`,
    [importId, refId, created, JSON.stringify(before), JSON.stringify(after)]
  );
}

async function attachPhotos(
  client: Queryable,
  importId: string,
  rowId: string,
  refId: string,
  rights: { image_reuse_rights: string | null; authorization_expires_on: string | null }
) {
  const allowed = rights.image_reuse_rights === 'commercial_cleared'
    || rights.image_reuse_rights === 'tenant_owned'
    || rights.image_reuse_rights === 'internal_only_attribution_required';
  if (!allowed) return;
  if (rights.authorization_expires_on && rights.authorization_expires_on < new Date().toISOString().slice(0, 10)) return;
  const images = await client.query<{ id: string; mime_type: string }>(
    `select id::text, mime_type from public.ff_catalog_doc_images
     where import_id = $1::uuid and row_id = $2::uuid and selected = true and withdrawn = false`,
    [importId, rowId]
  );
  for (const image of images.rows) {
    await client.query(
      `insert into public.ff_catalog_media (
         commercial_ref_id, kind, remote_url, license_status, valid_until, provenance
       ) values ($1::uuid, 'other', $2, $3, $4::date, $5)`,
      [
        refId,
        `ff-doc://${importId}/${image.id}`,
        rights.image_reuse_rights === 'commercial_cleared' ? 'commercial_cleared' : 'attribution_only',
        rights.authorization_expires_on,
        'documentary_import',
      ]
    );
  }
}
