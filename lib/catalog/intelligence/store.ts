import type { PoolClient } from 'pg';

import { withSuperAdmin } from '../isolated-db.ts';
import { CATALOG_PROMPT_VERSION, CATALOG_TAXONOMY_VERSION } from './instructions.ts';
import {
  classifyReference,
  dictionaryVersion,
  estimateCatalogCostCents,
  sourceBlocked,
  type ClassifiedRow,
} from './engine.ts';
import { dictionaryWriteAllowed } from './protection.ts';
import {
  buildSyntheticCatalog,
  syntheticInput,
} from './synthetic-set.ts';
import type { CatalogProposal, DictionaryEntry, GenericTypeRef, IntelligenceInput } from './schema.ts';

const BATCH = 25;

export type IntelligenceJob = {
  id: string;
  status: string;
  sourceName: string | null;
  scope: string;
  budgetCents: number;
  spentCents: number;
  promptTokens: number;
  completionTokens: number;
  estimatedCents: number;
  totalRows: number;
  processedRows: number;
  attempts: number;
  lastError: string | null;
  actorName: string;
  createdAt: string;
  finishedAt: string | null;
};

export type StoredProposal = {
  id: string;
  jobId: string;
  rowIndex: number;
  attribute: string;
  originalName: string | null;
  proposedValue: string | null;
  evidence: string | null;
  method: string;
  source: string;
  confidence: number | null;
  model: string | null;
  promptVersion: string;
  validationStatus: string;
  createdAt: string;
  protected: boolean;
  discrepancy: string | null;
  abstentionReason: string | null;
};

async function loadContext(client: PoolClient, scope: 'global' | 'restricted', sourceName: string | null) {
  const dictionaries = await client.query<DictionaryEntry>(
    `select kind, scope, source_name as "sourceName", term, value,
            family_name as "familyName", subfamily_name as "subfamilyName", status
     from public.ff_catalog_intelligence_dictionary
     where scope = 'global' or (scope = 'restricted' and source_name = $1)`,
    [sourceName]
  );
  const genericTypes = await client.query<GenericTypeRef>(
    `select id, generic_product_type as name from public.ff_master_catalog_products`
  );
  const version = dictionaryVersion(dictionaries.rows);
  const prior = await client.query<{ fingerprint: string; proposals: CatalogProposal[] | null }>(
    `select fingerprint, proposals
     from public.ff_catalog_intelligence_cache
     where taxonomy_version = $1 and prompt_version = $2 and dictionary_version = $3`,
    [CATALOG_TAXONOMY_VERSION, CATALOG_PROMPT_VERSION, version]
  );
  return {
    dictionaries: dictionaries.rows.filter((entry) => entry.scope === 'global' || scope === 'restricted'),
    genericTypes: genericTypes.rows,
    priorFingerprints: new Set(prior.rows.map((row) => row.fingerprint)),
    priorResults: new Map(prior.rows.map((row) => [row.fingerprint, row.proposals ?? []])),
    observedAt: new Date().toISOString(),
    dictionaryVersion: version,
  };
}

export async function createIntelligenceJob(input: {
  profileId: string;
  actorName: string;
  sourceName: string;
  scope: 'global' | 'restricted';
  budgetCents: number;
  items: IntelligenceInput[];
}): Promise<string> {
  if (sourceBlocked(input.sourceName)) {
    throw new Error('hefame_enrichment_blocked');
  }
  if (input.items.length > 200) {
    throw new Error('intelligence_batch_too_large');
  }
  if (!Number.isInteger(input.budgetCents) || input.budgetCents <= 0) {
    throw new Error('intelligence_budget_required');
  }
  return withSuperAdmin(input.profileId, async (client) => {
    const created = await client.query<{ id: string }>(
      `insert into public.ff_catalog_intelligence_jobs (
         scope, source_name, budget_cents, estimated_cents, total_rows, items, actor_name, created_by
       ) values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::uuid)
       returning id::text`,
      [
        input.scope,
        input.sourceName,
        input.budgetCents,
        estimateCatalogCostCents(input.items.length),
        input.items.length,
        JSON.stringify(input.items),
        input.actorName,
        input.profileId,
      ]
    );
    return created.rows[0].id;
  });
}

export async function stepIntelligenceJob(profileId: string, jobId: string): Promise<IntelligenceJob> {
  return withSuperAdmin(profileId, async (client) => {
    const running = await client.query<{ id: string }>(
      `select id::text from public.ff_catalog_intelligence_jobs where status = 'running' and id <> $1::uuid`,
      [jobId]
    );
    if (running.rows.length > 0) throw new Error('intelligence_concurrency_limit');
    const current = await client.query<{
      status: string;
      scope: 'global' | 'restricted';
      source_name: string | null;
      checkpoint: number;
      attempts: number;
      max_attempts: number;
      items: IntelligenceInput[];
    }>(
      `select status, scope, source_name, checkpoint, attempts, max_attempts, items
       from public.ff_catalog_intelligence_jobs where id = $1::uuid`,
      [jobId]
    );
    const job = current.rows[0];
    if (!job) throw new Error('intelligence_job_missing');
    if (job.status === 'cancelled' || job.status === 'completed') return (await readJob(client, jobId))!;
    if (job.status === 'error' && job.attempts >= job.max_attempts) throw new Error('intelligence_retries_exhausted');
    if (sourceBlocked(job.source_name)) throw new Error('hefame_enrichment_blocked');
    await client.query(
      `update public.ff_catalog_intelligence_jobs set status = 'running' where id = $1::uuid`,
      [jobId]
    );
    const context = await loadContext(client, job.scope, job.source_name);
    const slice = job.items.slice(job.checkpoint, job.checkpoint + BATCH);
    for (const item of slice) {
      const classified: ClassifiedRow = classifyReference(item, context);
      for (const proposal of classified.proposals) {
        await client.query(
          `insert into public.ff_catalog_intelligence_proposals (
             job_id, row_index, fingerprint, scope, source_name, attribute, original_name,
             proposed_value, evidence, method, source, confidence, model, prompt_version, taxonomy_version,
             is_protected, discrepancy, abstention_reason
           ) values (
             $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, null, $12, $13, $14, $15, $16, $17
           ) on conflict (job_id, row_index, attribute) do nothing`,
          [
            jobId,
            item.rowIndex,
            classified.fingerprint,
            job.scope,
            job.source_name,
            proposal.attribute,
            item.name,
            proposal.value,
            proposal.evidence,
            proposal.method,
            proposal.source,
            proposal.model,
            proposal.promptVersion,
            proposal.taxonomyVersion,
            proposal.protected,
            proposal.discrepancy,
            proposal.abstentionReason,
          ]
        );
      }
      await client.query(
        `insert into public.ff_catalog_intelligence_cache
           (fingerprint, taxonomy_version, prompt_version, dictionary_version, proposals)
         values ($1, $2, $3, $4, $5::jsonb)
         on conflict (fingerprint, taxonomy_version, prompt_version, dictionary_version)
         do update set proposals = excluded.proposals
         where jsonb_array_length(coalesce(public.ff_catalog_intelligence_cache.proposals, '[]'::jsonb))
             < jsonb_array_length(excluded.proposals)`,
        [
          classified.fingerprint,
          proposalVersion(classified),
          CATALOG_PROMPT_VERSION,
          context.dictionaryVersion,
          JSON.stringify(classified.proposals),
        ]
      );
    }
    const processed = job.checkpoint + slice.length;
    const done = processed >= job.items.length;
    await client.query(
      `update public.ff_catalog_intelligence_jobs
       set status = $2, checkpoint = $3, processed_rows = $3, finished_at = case when $4 then now() else null end, last_error = null
       where id = $1::uuid`,
      [jobId, done ? 'completed' : 'queued', processed, done]
    );
    return (await readJob(client, jobId))!;
  });
}

function proposalVersion(row: ClassifiedRow): string {
  return row.proposals[0]?.taxonomyVersion ?? CATALOG_TAXONOMY_VERSION;
}

async function readJob(client: PoolClient, jobId: string): Promise<IntelligenceJob | null> {
  const rows = await client.query<IntelligenceJob>(
    `select id::text, status, source_name as "sourceName", scope, budget_cents as "budgetCents",
            spent_cents as "spentCents", prompt_tokens as "promptTokens",
            completion_tokens as "completionTokens", estimated_cents::float as "estimatedCents",
            total_rows as "totalRows", processed_rows as "processedRows", attempts,
            last_error as "lastError", actor_name as "actorName", created_at::text as "createdAt",
            finished_at::text as "finishedAt"
     from public.ff_catalog_intelligence_jobs where id = $1::uuid`,
    [jobId]
  );
  return rows.rows[0] ?? null;
}

export async function runIntelligenceJob(profileId: string, jobId: string): Promise<IntelligenceJob> {
  let latest: IntelligenceJob | null = null;
  try {
    for (let batch = 0; batch < 8; batch += 1) {
      latest = await stepIntelligenceJob(profileId, jobId);
      if (latest.status === 'completed' || latest.status === 'cancelled' || latest.status === 'error') break;
    }
  } catch (error) {
    await withSuperAdmin(profileId, async (client) => {
      await client.query(
        `update public.ff_catalog_intelligence_jobs
         set status = 'error', attempts = attempts + 1, last_error = $2
         where id = $1::uuid and attempts < max_attempts`,
        [jobId, error instanceof Error ? error.message : 'intelligence_error']
      );
    });
    throw error;
  }
  if (!latest) throw new Error('intelligence_job_missing');
  return latest;
}

export async function previewImportIntelligence(profileId: string, importId: string): Promise<{
  blocked: boolean;
  reason: string;
  total: number;
  known: number;
  rule: number;
  needsModel: number;
  conflict: number;
  pending: number;
  estimatedCents: number;
}> {
  return withSuperAdmin(profileId, async (client) => {
    const header = await client.query<{ source_name: string; total: number }>(
      `select source_name, (select count(*)::int from public.ff_catalog_import_review_rows where import_id = imports.id) as total
       from public.ff_catalog_universal_imports imports where id = $1::uuid`,
      [importId]
    );
    const row = header.rows[0];
    if (!row) throw new Error('intelligence_import_missing');
    if (sourceBlocked(row.source_name) || row.total > 200) {
      return {
        blocked: true,
        reason: sourceBlocked(row.source_name)
          ? 'Hefame permanece fuera del motor. No se leen sus filas para clasificarlas.'
          : 'Esta importación supera el lote de esta fase.',
        total: row.total,
        known: 0,
        rule: 0,
        needsModel: 0,
        conflict: 0,
        pending: 0,
        estimatedCents: 0,
      };
    }
    const names = await client.query<{ row_index: number; display_name: string | null; brand: string | null; manufacturer: string | null }>(
      `select row_index, display_name, brand, manufacturer
       from public.ff_catalog_import_review_rows where import_id = $1::uuid order by row_index`,
      [importId]
    );
    const context = await loadContext(client, 'restricted', row.source_name);
    const classified = names.rows.map((item) => classifyReference({
      rowIndex: item.row_index,
      name: item.display_name,
      cn: null,
      ean: null,
      brand: item.brand,
      manufacturer: item.manufacturer,
      officialName: null,
      officialLaboratory: null,
      sourceName: row.source_name,
      scope: 'restricted',
    }, context));
    const summary = classified.reduce((acc, item) => {
      acc[item.bucket] += 1;
      return acc;
    }, { known: 0, rule: 0, needs_model: 0, conflict: 0, pending: 0 });
    return {
      blocked: false,
      reason: '',
      total: row.total,
      known: summary.known,
      rule: summary.rule,
      needsModel: summary.needs_model,
      conflict: summary.conflict,
      pending: summary.pending,
      estimatedCents: estimateCatalogCostCents(row.total),
    };
  });
}

export async function executeImportIntelligence(input: {
  profileId: string;
  actorName: string;
  importId: string;
  budgetCents: number;
}): Promise<string> {
  const preview = await previewImportIntelligence(input.profileId, input.importId);
  if (preview.blocked) throw new Error('intelligence_import_blocked');
  return withSuperAdmin(input.profileId, async (client) => {
    const header = await client.query<{ source_name: string }>(
      `select source_name from public.ff_catalog_universal_imports where id = $1::uuid`,
      [input.importId]
    );
    const sourceName = header.rows[0]?.source_name ?? '';
    if (sourceBlocked(sourceName)) throw new Error('hefame_enrichment_blocked');
    const names = await client.query<{ row_index: number; display_name: string | null; brand: string | null; manufacturer: string | null }>(
      `select row_index, display_name, brand, manufacturer
       from public.ff_catalog_import_review_rows where import_id = $1::uuid order by row_index limit 200`,
      [input.importId]
    );
    const items: IntelligenceInput[] = names.rows.map((item) => ({
      rowIndex: item.row_index,
      name: item.display_name,
      cn: null,
      ean: null,
      brand: item.brand,
      manufacturer: item.manufacturer,
      officialName: null,
      officialLaboratory: null,
      sourceName,
      scope: 'restricted',
    }));
    const created = await client.query<{ id: string }>(
      `insert into public.ff_catalog_intelligence_jobs (
         scope, source_name, budget_cents, estimated_cents, total_rows, items, actor_name, created_by
       ) values ('restricted', $1, $2, $3, $4, $5::jsonb, $6, $7::uuid)
       returning id::text`,
      [sourceName, input.budgetCents, estimateCatalogCostCents(items.length), items.length, JSON.stringify(items), input.actorName, input.profileId]
    );
    return created.rows[0].id;
  });
}

export async function createSyntheticJob(profileId: string, actorName: string, budgetCents: number): Promise<string> {
  const items = buildSyntheticCatalog().map(syntheticInput);
  return createIntelligenceJob({
    profileId,
    actorName,
    sourceName: 'Conjunto sintético B.1.4.1',
    scope: 'global',
    budgetCents,
    items,
  });
}

export async function cancelIntelligenceJob(profileId: string, jobId: string): Promise<void> {
  await withSuperAdmin(profileId, async (client) => {
    await client.query(
      `update public.ff_catalog_intelligence_jobs
       set status = 'cancelled', finished_at = now()
       where id = $1::uuid and status = any (array['queued', 'running', 'error'])`,
      [jobId]
    );
  });
}

export async function listIntelligenceJobs(profileId: string): Promise<IntelligenceJob[]> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<IntelligenceJob>(
      `select id::text, status, source_name as "sourceName", scope, budget_cents as "budgetCents",
              spent_cents as "spentCents", prompt_tokens as "promptTokens",
              completion_tokens as "completionTokens", estimated_cents::float as "estimatedCents",
              total_rows as "totalRows", processed_rows as "processedRows", attempts,
              last_error as "lastError", actor_name as "actorName", created_at::text as "createdAt",
              finished_at::text as "finishedAt"
       from public.ff_catalog_intelligence_jobs
       order by created_at desc
       limit 20`
    );
    return rows.rows;
  });
}

export async function listIntelligenceProposals(input: {
  profileId: string;
  status: string;
  attribute: string;
  query: string;
  page: number;
  unknown?: boolean;
}): Promise<{ total: number; rows: StoredProposal[] }> {
  return withSuperAdmin(input.profileId, async (client) => {
    const params: unknown[] = [];
    const filters: string[] = [];
    if (input.status) {
      params.push(input.status);
      filters.push(`validation_status = $${params.length}`);
    }
    if (input.attribute) {
      params.push(input.attribute);
      filters.push(`attribute = $${params.length}`);
    }
    if (input.unknown) filters.push('proposed_value is null');
    if (input.query.trim()) {
      params.push(`%${input.query.trim().replace(/[%_]/g, '')}%`);
      filters.push(`(original_name ilike $${params.length} or coalesce(proposed_value, '') ilike $${params.length})`);
    }
    const where = filters.length ? `where ${filters.join(' and ')}` : '';
    const counted = await client.query<{ total: number }>(
      `select count(*)::int as total from public.ff_catalog_intelligence_proposals ${where}`,
      params
    );
    const page = Math.max(1, input.page);
    params.push(25, (page - 1) * 25);
    const rows = await client.query<StoredProposal>(
      `select id::text, job_id::text as "jobId", row_index as "rowIndex", attribute,
              original_name as "originalName", proposed_value as "proposedValue", evidence,
              method, source, confidence::float as confidence, model, prompt_version as "promptVersion",
              validation_status as "validationStatus", created_at::text as "createdAt",
              is_protected as "protected", discrepancy, abstention_reason as "abstentionReason"
       from public.ff_catalog_intelligence_proposals
       ${where}
       order by created_at desc, row_index, attribute
       limit $${params.length - 1} offset $${params.length}`,
      params
    );
    return { total: counted.rows[0]?.total ?? 0, rows: rows.rows };
  });
}

export async function reviewProposals(input: {
  profileId: string;
  ids: string[];
  decision: 'accepted' | 'rejected';
}): Promise<number> {
  const ids = input.ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 50);
  if (ids.length === 0) return 0;
  return withSuperAdmin(input.profileId, async (client) => {
    const updated = await client.query(
      `update public.ff_catalog_intelligence_proposals
       set validation_status = $2
       where id = any($1::uuid[]) and validation_status = 'pending'`,
      [ids, input.decision]
    );
    const rows = await client.query<{
      attribute: string;
      proposed_value: string | null;
      original_name: string | null;
      scope: 'global' | 'restricted';
      source_name: string | null;
      evidence: string | null;
      method: string;
    }>(
      `select attribute, proposed_value, original_name, scope, source_name, evidence, method
       from public.ff_catalog_intelligence_proposals where id = any($1::uuid[])`,
      [ids]
    );
    for (const row of rows.rows) {
      if (!row.proposed_value) continue;
      if (row.attribute !== 'brand' && row.attribute !== 'family') continue;
      if (!dictionaryWriteAllowed(row.method)) continue;
      await client.query(
        `insert into public.ff_catalog_intelligence_dictionary
           (kind, scope, source_name, term, value, family_name, status, evidence)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          row.attribute === 'brand' ? 'brand' : 'classification',
          row.scope,
          row.scope === 'restricted' ? row.source_name : null,
          row.attribute === 'brand' ? row.proposed_value : row.original_name ?? row.proposed_value,
          row.proposed_value,
          row.attribute === 'family' ? row.proposed_value : null,
          input.decision === 'accepted' ? 'approved' : 'rejected',
          'Decisión humana sobre una propuesta. No modifica el maestro.',
        ]
      );
    }
    return updated.rowCount ?? 0;
  });
}

export async function listIntelligenceDictionary(profileId: string): Promise<DictionaryEntry[]> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<DictionaryEntry>(
      `select kind, scope, source_name as "sourceName", term, value,
              family_name as "familyName", subfamily_name as "subfamilyName", status
       from public.ff_catalog_intelligence_dictionary
       order by kind, term
       limit 100`
    );
    return rows.rows;
  });
}

export async function intelligenceSettings(profileId: string): Promise<{ autoOnAuthorized: boolean }> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<{ auto: boolean }>(
      `select auto_on_authorized as auto from public.ff_catalog_intelligence_settings where id = true`
    );
    return { autoOnAuthorized: rows.rows[0]?.auto === true };
  });
}

export async function setIntelligenceAuto(profileId: string, _enabled: boolean): Promise<void> {
  await withSuperAdmin(profileId, async (client) => {
    await client.query(
      `insert into public.ff_catalog_intelligence_settings (id, auto_on_authorized)
       values (true, $1)
       on conflict (id) do update set auto_on_authorized = excluded.auto_on_authorized`,
      [false]
    );
  });
}

export async function intelligenceOverview(profileId: string): Promise<{
  pending: number;
  accepted: number;
  rejected: number;
  cache: number;
  model: number;
  unknown: number;
  errors: number;
}> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<{
      pending: number;
      accepted: number;
      rejected: number;
      cache: number;
      model: number;
      unknown: number;
    }>(
      `select count(*) filter (where validation_status = 'pending')::int as pending,
              count(*) filter (where validation_status = 'accepted')::int as accepted,
              count(*) filter (where validation_status = 'rejected')::int as rejected,
              count(*) filter (where method = 'prior')::int as cache,
              count(*) filter (where method = 'model')::int as model,
              count(*) filter (where proposed_value is null)::int as unknown
       from public.ff_catalog_intelligence_proposals`
    );
    const jobs = await client.query<{ errors: number }>(
      `select count(*) filter (where status = 'error' or last_error is not null)::int as errors
       from public.ff_catalog_intelligence_jobs`
    );
    return { ...rows.rows[0], errors: jobs.rows[0]?.errors ?? 0 };
  });
}

export async function costSnapshot(profileId: string): Promise<{
  jobs: number;
  promptTokens: number;
  completionTokens: number;
  spentCents: number;
  estimatedCents: number;
}> {
  return withSuperAdmin(profileId, async (client) => {
    const rows = await client.query<{
      jobs: number;
      promptTokens: number;
      completionTokens: number;
      spentCents: number;
      estimatedCents: number;
    }>(
      `select count(*)::int as jobs,
              coalesce(sum(prompt_tokens), 0)::int as "promptTokens",
              coalesce(sum(completion_tokens), 0)::int as "completionTokens",
              coalesce(sum(spent_cents), 0)::int as "spentCents",
              coalesce(sum(estimated_cents), 0)::float as "estimatedCents"
       from public.ff_catalog_intelligence_jobs`
    );
    return rows.rows[0];
  });
}
