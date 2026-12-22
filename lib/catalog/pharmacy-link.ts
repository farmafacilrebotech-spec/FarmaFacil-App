import type { PoolClient } from 'pg';

import { withSuperAdmin } from './isolated-db.ts';

export const PHARMACY_AVAILABILITY = [
  { value: 'available', label: 'Disponible físicamente' },
  { value: 'on_request', label: 'Disponible bajo pedido' },
  { value: 'confirm_with_pharmacy', label: 'Consultar disponibilidad' },
  { value: 'unavailable', label: 'No comercializado' },
] as const;

export type PharmacyAvailability = (typeof PHARMACY_AVAILABILITY)[number]['value'];

async function one<T>(client: PoolClient, sql: string, params: unknown[] = []): Promise<T> {
  const result = await client.query<{ result: T }>(sql, params);
  return result.rows[0].result;
}

export async function listLinkPharmacies(profileId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ id: string; name: string }>(
      `select id, name from public.pharmacies order by name`
    );
    return result.rows;
  });
}

export async function searchLinkCandidates(
  profileId: string,
  filters: {
    query?: string;
    brand?: string;
    laboratory?: string;
    category?: string;
    provider?: string;
    page?: number;
  }
) {
  return withSuperAdmin(profileId, (client) =>
    one<{ page: number; pageSize: number; total: number; rows: Array<Record<string, unknown>> }>(
      client,
      'select public.ff_catalog_pharmacy_link_candidates($1, $2, $3, $4, $5, $6, 25) as result',
      [
        filters.query ?? null,
        filters.brand ?? null,
        filters.laboratory ?? null,
        filters.category ?? null,
        filters.provider ?? null,
        filters.page ?? 1,
      ]
    )
  );
}

export async function previewLinkFilter(
  profileId: string,
  input: {
    pharmacyId: string;
    brand?: string;
    laboratory?: string;
    category?: string;
    provider?: string;
  }
) {
  return withSuperAdmin(profileId, (client) =>
    one<Record<string, unknown>>(
      client,
      'select public.ff_catalog_pharmacy_link_preview($1, $2, $3, $4, $5) as result',
      [
        input.pharmacyId,
        input.brand ?? null,
        input.laboratory ?? null,
        input.category ?? null,
        input.provider ?? null,
      ]
    )
  );
}

export async function linkRefsToPharmacy(
  profileId: string,
  input: { pharmacyId: string; refIds: string[]; availability: PharmacyAvailability }
) {
  if (input.refIds.length === 0) {
    throw new Error('selection_required');
  }
  return withSuperAdmin(profileId, (client) =>
    one<Record<string, unknown>>(
      client,
      'select public.ff_catalog_link_refs_to_pharmacy($1, $2::uuid[], $3) as result',
      [input.pharmacyId, input.refIds, input.availability]
    )
  );
}
