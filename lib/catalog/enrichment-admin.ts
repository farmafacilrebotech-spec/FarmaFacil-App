import type { PoolClient } from 'pg';

import { withSuperAdmin } from './isolated-db.ts';

async function one<T>(client: PoolClient, sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query<{ result: T }>(sql, params);
  return result.rows[0].result;
}

export async function loadEnrichmentBoard(profileId: string) {
  return withSuperAdmin(profileId, (client) =>
    one<Record<string, number>>(client, 'select public.ff_catalog_enrichment_board() as result')
  );
}

export async function listCatalogProviders(profileId: string, query = '') {
  return withSuperAdmin(profileId, (client) =>
    one<Array<Record<string, unknown>>>(
      client,
      'select public.ff_catalog_list_providers($1) as result',
      [query || null]
    )
  );
}

export async function listCatalogBrands(profileId: string, query = '') {
  return withSuperAdmin(profileId, (client) =>
    one<Array<Record<string, unknown>>>(
      client,
      'select public.ff_catalog_list_brands($1) as result',
      [query || null]
    )
  );
}

export async function listCatalogTaxonomy(profileId: string) {
  return withSuperAdmin(profileId, (client) =>
    one<Array<Record<string, unknown>>>(client, 'select public.ff_catalog_list_taxonomy() as result')
  );
}

export async function listUsageAuthorizations(profileId: string, refId?: string) {
  return withSuperAdmin(profileId, (client) =>
    one<Array<Record<string, unknown>>>(
      client,
      'select public.ff_catalog_list_authorizations($1) as result',
      [refId ?? null]
    )
  );
}

export async function upsertCatalogProvider(
  profileId: string,
  input: { name: string; kind: string; sourceCode?: string; notes?: string }
) {
  return withSuperAdmin(profileId, (client) =>
    one<string>(client, 'select public.ff_catalog_upsert_provider($1, $2, $3, $4) as result', [
      input.name,
      input.kind,
      input.sourceCode ?? null,
      input.notes ?? null,
    ])
  );
}

export async function upsertCatalogBrand(
  profileId: string,
  input: { name: string; providerId?: string | null }
) {
  return withSuperAdmin(profileId, (client) =>
    one<string>(client, 'select public.ff_catalog_upsert_brand($1, $2) as result', [
      input.name,
      input.providerId ?? null,
    ])
  );
}

export async function upsertCatalogRange(
  profileId: string,
  input: { brandId: string; name: string }
) {
  return withSuperAdmin(profileId, (client) =>
    one<string>(client, 'select public.ff_catalog_upsert_range($1, $2) as result', [
      input.brandId,
      input.name,
    ])
  );
}

export async function upsertCatalogSubcategory(
  profileId: string,
  input: { categoryId: string; slug: string; name: string }
) {
  return withSuperAdmin(profileId, (client) =>
    one<string>(client, 'select public.ff_catalog_upsert_subcategory($1, $2, $3) as result', [
      input.categoryId,
      input.slug,
      input.name,
    ])
  );
}

export async function updateRefEnrichment(
  profileId: string,
  input: {
    refId: string;
    description?: string | null;
    synonyms?: string[] | null;
    searchTags?: string[] | null;
    originSupplier?: string | null;
    sourceCode?: string;
  }
) {
  return withSuperAdmin(profileId, (client) =>
    one<Record<string, unknown>>(
      client,
      `select public.ff_catalog_update_ref_enrichment(
        $1, $2, $3, $4, $5, null, null, null, null, null, $6
      ) as result`,
      [
        input.refId,
        input.description ?? null,
        input.synonyms ?? null,
        input.searchTags ?? null,
        input.originSupplier ?? null,
        input.sourceCode ?? 'other',
      ]
    )
  );
}

export async function grantCatalogUsage(
  profileId: string,
  input: {
    refId: string;
    resourceKind: 'text' | 'image';
    rights: string;
    grantedBy?: string;
    validFrom?: string;
    validUntil?: string | null;
    provenance?: string;
  }
) {
  return withSuperAdmin(profileId, (client) =>
    one<string>(
      client,
      'select public.ff_catalog_grant_usage($1, $2, $3, $4, $5, $6, $7, null) as result',
      [
        input.refId,
        input.resourceKind,
        input.rights,
        input.grantedBy ?? null,
        input.validFrom ?? null,
        input.validUntil ?? null,
        input.provenance ?? null,
      ]
    )
  );
}

export async function revokeCatalogUsage(
  profileId: string,
  authorizationId: string,
  reason?: string
) {
  return withSuperAdmin(profileId, async (client) => {
    await client.query('select public.ff_catalog_revoke_usage($1, $2)', [
      authorizationId,
      reason ?? null,
    ]);
  });
}

export async function registerPresentationMedia(
  profileId: string,
  input: { refId: string; url: string; provenance?: string }
) {
  return withSuperAdmin(profileId, (client) =>
    one<string>(
      client,
      'select public.ff_catalog_register_presentation_media($1, $2, $3, $4) as result',
      [input.refId, input.url, 'other', input.provenance ?? null]
    )
  );
}
