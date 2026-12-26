import { withSuperAdmin } from './isolated-db.ts';
import {
  classificationOf,
  productKey,
  sameClassification,
  type ClassificationRule,
  type ClassificationValue,
  type RuleScope,
  type RuleStatus,
} from './correction-rules.ts';

type Client = { query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }> };

export type CorrectionSnapshot = {
  corrections: Array<{
    id: string; productName: string; brand: string | null; laboratory: string | null;
    previous: ClassificationValue; next: ClassificationValue;
    evidence: string | null; reason: string | null; author: string; createdAt: string;
  }>;
  rules: Array<ClassificationRule & { correctionId: string; reason: string | null; createdAt: string }>;
  history: Array<{ id: string; ruleId: string; previous: string | null; next: string; reason: string | null; author: string; createdAt: string }>;
};

/** La 194 puede no estar aplicada. En ese caso todo sigue como en la fase 5.3. */
async function installed(client: Client): Promise<boolean> {
  const result = await client.query<{ ready: boolean }>(
    `select to_regprocedure('public.ff_classification_snapshot_v1()') is not null as ready`
  );
  return Boolean(result.rows[0]?.ready);
}

export async function loadApprovedRules(client: Client): Promise<ClassificationRule[]> {
  if (!(await installed(client))) return [];
  const result = await client.query<{ snapshot: CorrectionSnapshot }>('select public.ff_classification_snapshot_v1() as snapshot');
  return (result.rows[0]?.snapshot.rules ?? []).filter((rule) => rule.status === 'approved');
}

export async function recordCorrection(client: Client, input: {
  importId: string; rowId: string; previous: Record<string, unknown>; next: Record<string, unknown>;
}): Promise<void> {
  const before = classificationOf(input.previous);
  const after = classificationOf(input.next);
  const key = productKey(input.next);
  if (sameClassification(before, after) || !key || !(await installed(client))) return;
  await client.query(
    'select public.ff_classification_record_v1($1::uuid, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)',
    [
      input.importId, input.rowId, key, String(input.next.name ?? key),
      input.next.brand ?? null, input.next.laboratory ?? null,
      JSON.stringify(before), JSON.stringify(after), input.next.description ?? null,
    ]
  );
}

export async function loadCorrectionSnapshot(profileId: string): Promise<CorrectionSnapshot | null> {
  return withSuperAdmin(profileId, async (client) => {
    if (!(await installed(client))) return null;
    const result = await client.query<{ snapshot: CorrectionSnapshot }>('select public.ff_classification_snapshot_v1() as snapshot');
    return result.rows[0]?.snapshot ?? null;
  });
}

export async function proposeRule(profileId: string, input: {
  correctionId: string; scope: RuleScope; range: string; condition: string; reason: string;
}): Promise<void> {
  await withSuperAdmin(profileId, (client) => client.query(
    'select public.ff_classification_rule_propose_v1($1::uuid, $2, $3, $4, $5)',
    [input.correctionId, input.scope, input.range, input.condition, input.reason]
  ));
}

export async function decideRule(profileId: string, input: { id: string; status: RuleStatus; reason: string }): Promise<void> {
  await withSuperAdmin(profileId, (client) => client.query(
    'select public.ff_classification_rule_decide_v1($1::uuid, $2, $3)', [input.id, input.status, input.reason]
  ));
}
