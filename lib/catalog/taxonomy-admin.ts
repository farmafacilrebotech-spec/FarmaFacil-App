import { withSuperAdmin } from './isolated-db.ts';

export type TaxonomySnapshot = {
  categories: Array<{
    id: string;
    slug: string;
    name: string;
    status: string;
    isCommercial: boolean;
    sortOrder: number;
    productCount: number;
  }>;
  subcategories: Array<{
    id: string;
    categoryId: string;
    slug: string;
    name: string;
    status: string;
    sortOrder: number;
    productCount: number;
  }>;
  productTypes: Array<{
    id: string;
    subcategoryId: string;
    slug: string;
    name: string;
    status: string;
    genericTypeId: string | null;
  }>;
  proposals: Array<{
    id: string;
    kind: string;
    parentSlug: string | null;
    name: string;
    slug: string;
    evidence: string | null;
    status: string;
    fictitious: boolean;
    materializedId: string | null;
    createdAt: string;
    decidedAt: string | null;
    reason: string | null;
  }>;
  audit: Array<{
    id: string;
    action: string;
    kind: string;
    nodeId: string | null;
    before: unknown;
    after: unknown;
    actorName: string | null;
    createdAt: string;
  }>;
};

const EMPTY: TaxonomySnapshot = {
  categories: [],
  subcategories: [],
  productTypes: [],
  proposals: [],
  audit: [],
};

export async function loadTaxonomySnapshot(profileId: string): Promise<TaxonomySnapshot> {
  try {
    return await withSuperAdmin(profileId, async (client) => {
      const result = await client.query<{ snapshot: TaxonomySnapshot }>(
        'select public.ff_taxonomy_snapshot_v1() as snapshot'
      );
      return result.rows[0]?.snapshot ?? EMPTY;
    });
  } catch {
    return EMPTY;
  }
}

export async function proposeTaxonomyNode(
  profileId: string,
  input: { kind: string; parentSlug: string; name: string; evidence: string; fictitious: boolean }
) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ result: { id: string; status: string; slug: string } }>(
      'select public.ff_taxonomy_propose_v1($1, $2, $3, $4, $5) as result',
      [input.kind, input.parentSlug, input.name, input.evidence, input.fictitious]
    );
    return result.rows[0]?.result;
  });
}

export async function editTaxonomyProposal(
  profileId: string,
  input: { id: string; name: string; parentSlug: string; evidence: string }
) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ result: { id: string; status: string; slug: string } }>(
      'select public.ff_taxonomy_edit_v1($1::uuid, $2, $3, $4) as result',
      [input.id, input.name, input.parentSlug, input.evidence]
    );
    return result.rows[0]?.result;
  });
}

export async function decideTaxonomyProposal(
  profileId: string,
  input: { id: string; decision: 'accepted' | 'rejected'; reason: string; materialize: boolean }
) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ result: { id: string; status: string } }>(
      'select public.ff_taxonomy_decide_v1($1::uuid, $2, $3, $4) as result',
      [input.id, input.decision, input.reason, input.materialize]
    );
    return result.rows[0]?.result;
  });
}

export async function revertTaxonomyProposal(profileId: string, id: string) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{ result: { id: string; status: string } }>(
      'select public.ff_taxonomy_revert_v1($1::uuid) as result',
      [id]
    );
    return result.rows[0]?.result;
  });
}
