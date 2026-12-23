import { withSuperAdmin } from './isolated-db.ts';
import { generateSearchTerms } from './search-lexicon.ts';
import { classifyFromLiteralText, generateSearchSynonyms } from './synonyms.ts';
import { enrichReferenceFromSources } from './web-enrich.ts';

export type CoverageBoard = {
  total: number;
  authorizedPhoto: number;
  pendingPhoto: number;
  genericImage: number;
  noImage: number;
  withoutDescription: number;
  withoutCategory: number;
  withoutCn: number;
  pendingReview: number;
  completeSheets: number;
  coveragePct: number;
};

export async function loadCoverageBoard(profileId: string): Promise<CoverageBoard> {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ result: CoverageBoard }>(
      `select public.ff_catalog_coverage_board() as result`
    );
    return result.rows[0].result;
  });
}

export async function runCoverageAction(
  profileId: string,
  action: 'images' | 'descriptions' | 'complete' | 'classify' | 'synonyms' | 'review' | 'approve',
  refIds: string[]
) {
  if (action === 'review') {
    return { ok: true as const, processed: 0, note: 'Las coincidencias dudosas permanecen en revisión.' };
  }
  const ids = refIds.slice(0, 50);
  let processed = 0;
  for (const refId of ids) {
    if (action === 'images' || action === 'descriptions' || action === 'complete') {
      await enrichReferenceFromSources(profileId, refId);
    }
    await withSuperAdmin(profileId, async (client) => {
      const current = await client.query<{
        display_name: string;
        brand: string | null;
        format_label: string | null;
        family_label: string | null;
        synonyms: string[] | null;
        search_tags: string[] | null;
        description: string | null;
      }>(
        `select display_name, brand, format_label, family_label, synonyms, search_tags, description
         from public.ff_catalog_commercial_refs where id = $1::uuid`,
        [refId]
      );
      const row = current.rows[0];
      if (!row) return;
      if (action === 'synonyms' || action === 'complete') {
        const generated = generateSearchSynonyms({ name: row.display_name, brand: row.brand, format: row.format_label, description: row.description });
        const generatedTerms = generateSearchTerms({ name: row.display_name, brand: row.brand, format: row.format_label, description: row.description });
        const synonyms = unique([...(row.synonyms ?? []), ...generated]);
        const tags = unique([...(row.search_tags ?? []), ...generatedTerms]);
        await client.query(
          `update public.ff_catalog_commercial_refs
              set synonyms = $2::text[], search_tags = $3::text[], updated_at = now()
            where id = $1::uuid and publication_status <> 'published'`,
          [refId, synonyms, tags]
        );
      }
      if (action === 'classify' || action === 'complete') {
        const classified = classifyFromLiteralText(`${row.display_name} ${row.brand ?? ''} ${row.format_label ?? ''}`);
        if (classified.category && !row.family_label) {
          await client.query(
            `update public.ff_catalog_commercial_refs
                set family_label = $2, subfamily_label = coalesce(subfamily_label, $3), updated_at = now()
              where id = $1::uuid and publication_status <> 'published'`,
            [refId, classified.category, classified.subcategory]
          );
        }
      }
      if (action === 'approve') {
        await client.query(
          `update public.ff_catalog_web_candidates
              set review_status = 'approved'
            where commercial_ref_id = $1::uuid and review_status = 'pending' and source_rank = 'maestro'`,
          [refId]
        );
      }
    });
    processed += 1;
  }
  return { ok: true as const, processed, published: 0 };
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
