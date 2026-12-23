import type { PoolClient } from 'pg';

import { withSuperAdmin } from './isolated-db.ts';
import type { StorageBytes } from './storage-measure.ts';

async function one<T>(client: PoolClient, sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query<{ result: T }>(sql, params);
  return result.rows[0].result;
}

export type PhotoSourceCount = {
  source: string;
  kind: string;
  available: number;
  authorized: number;
};

export type MasterIndicators = {
  totalRefs: number;
  commercialRefs: number;
  photosBySource: PhotoSourceCount[];
  medicines: number;
  medicinesOtc: number;
  medicinesPrescription: number;
  presentations: number;
  parapharmacy: number;
  otcPresentations: number;
  prescriptionPresentations: number;
  unclassified: number;
  snsAccessories: number;
  withPhoto: number;
  withoutPhoto: number;
  photosAuthorized: number;
  commercialized: number;
  notCommercialized: number;
  suspended: number;
  revoked: number;
  otcAuthorizedCommercialized: number;
  activeSupply: number;
  genericTypes: number;
  duplicateCn: number;
  schedulesEnabled: number;
  published: number;
};

export type ReferenceRow = {
  id: string;
  name: string;
  brand: string | null;
  laboratory: string | null;
  format: string | null;
  family: string | null;
  subfamily: string | null;
  productType: string;
  authorization: string | null;
  commercialization: string | null;
  publication: string | null;
  validation: string | null;
  updatedAt: string;
  registration: string | null;
  cn: string | null;
  barcode: string | null;
  hasPhoto: boolean;
  photoAuthorized: boolean;
  source: string | null;
};

export type ReferencePage = {
  page: number;
  pageSize: number;
  total: number;
  rows: ReferenceRow[];
};

export type ReferenceFilters = {
  query?: string;
  productType?: string;
  authorization?: string;
  commercialization?: string;
  photo?: string;
  supply?: string;
  validation?: string;
  family?: string;
  subfamily?: string;
  page?: number;
  pageSize?: number;
  sort?: string;
  direction?: string;
};

const SEARCH_SQL = `select public.ff_catalog_master_search(
  $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
) as result`;

export async function loadIndicators(profileId: string): Promise<MasterIndicators> {
  return withSuperAdmin(profileId, (client) =>
    one<MasterIndicators>(client, 'select public.ff_catalog_master_indicators() as result')
  );
}

export async function searchReferences(
  profileId: string,
  filters: ReferenceFilters
): Promise<ReferencePage> {
  return withSuperAdmin(profileId, (client) =>
    one<ReferencePage>(client, SEARCH_SQL, [
      filters.query ?? null,
      filters.productType ?? null,
      filters.authorization ?? null,
      filters.commercialization ?? null,
      filters.photo ?? null,
      filters.supply ?? null,
      filters.validation ?? null,
      filters.family ?? null,
      filters.subfamily ?? null,
      filters.page ?? 1,
      filters.pageSize ?? 25,
      filters.sort ?? null,
      filters.direction ?? null,
    ])
  );
}

export async function loadSheet(profileId: string, id: string): Promise<Record<string, unknown> | null> {
  return withSuperAdmin(profileId, (client) =>
    one<Record<string, unknown> | null>(
      client,
      'select public.ff_catalog_master_sheet($1) as result',
      [id]
    )
  );
}

export async function loadActivity(profileId: string): Promise<Record<string, unknown>> {
  return withSuperAdmin(profileId, (client) =>
    one(client, 'select public.ff_catalog_master_activity() as result')
  );
}

export async function loadSources(profileId: string): Promise<Array<Record<string, unknown>>> {
  return withSuperAdmin(profileId, (client) =>
    one(client, 'select public.ff_catalog_master_sources() as result')
  );
}

export async function loadLaboratories(
  profileId: string,
  query: string,
  page: number,
  sort?: string,
  direction?: string
): Promise<Record<string, unknown>> {
  return withSuperAdmin(profileId, (client) =>
    one(client, 'select public.ff_catalog_master_laboratories($1, $2, 50, $3, $4) as result', [
      query || null,
      page,
      sort ?? null,
      direction ?? null,
    ])
  );
}

export async function loadGenericTypes(
  profileId: string
): Promise<Array<{ id: string; name: string }>> {
  return withSuperAdmin(profileId, (client) =>
    one(client, 'select public.ff_catalog_master_generic_types() as result')
  );
}

export async function loadStorage(profileId: string): Promise<StorageBytes & {
  payloadCount: number;
  duplicatePayloads: number;
  criterion: string;
}> {
  try {
    return await withSuperAdmin(profileId, (client) =>
      one(client, 'select public.ff_catalog_storage_bytes() as result')
    );
  } catch {
    return {
      databaseBytes: 0,
      heapBytes: 0,
      auxiliaryBytes: 0,
      indexBytes: 0,
      catalogBytes: 0,
      payloadCount: 0,
      duplicatePayloads: 0,
      criterion: 'bytes-once',
    };
  }
}

export async function loadSyncStatus(profileId: string): Promise<Record<string, unknown>> {
  return withSuperAdmin(profileId, (client) =>
    one(client, 'select public.ff_catalog_sync_status() as result')
  );
}
