/**
 * Reutilización de correcciones manuales del SuperAdmin.
 * Una corrección individual queda como ejemplo. No se convierte sola en regla universal.
 * No entrena modelos externos.
 */

export type CorrectionScope = 'product' | 'range' | 'brand' | 'laboratory' | 'general';
export type RuleStatus = 'pending' | 'approved' | 'inactive' | 'reverted';

export type ClassificationCorrection = {
  id: string;
  productId: string;
  productName: string;
  brand: string | null;
  laboratory: string | null;
  range: string | null;
  field: 'category' | 'subcategory' | 'productType';
  previousValue: string | null;
  newValue: string | null;
  evidence: string | null;
  author: string;
  at: string;
  reason: string | null;
};

export type ClassificationExample = {
  id: string;
  correctionId: string;
  productName: string;
  brand: string | null;
  laboratory: string | null;
  field: ClassificationCorrection['field'];
  value: string | null;
  status: 'recorded';
};

export type ClassificationRule = {
  id: string;
  exampleId: string;
  scope: CorrectionScope;
  scopeValue: string | null;
  field: ClassificationCorrection['field'];
  value: string | null;
  status: RuleStatus;
  author: string;
  at: string;
  reason: string | null;
};

export type CorrectionStore = {
  corrections: ClassificationCorrection[];
  examples: ClassificationExample[];
  rules: ClassificationRule[];
};

export function emptyCorrectionStore(): CorrectionStore {
  return { corrections: [], examples: [], rules: [] };
}

function nextId(prefix: string, size: number): string {
  return `${prefix}-${size + 1}`;
}

export function recordManualCorrection(
  store: CorrectionStore,
  input: Omit<ClassificationCorrection, 'id'>
): { store: CorrectionStore; correction: ClassificationCorrection; example: ClassificationExample } {
  const correction: ClassificationCorrection = { ...input, id: nextId('corr', store.corrections.length) };
  const example: ClassificationExample = {
    id: nextId('ex', store.examples.length),
    correctionId: correction.id,
    productName: correction.productName,
    brand: correction.brand,
    laboratory: correction.laboratory,
    field: correction.field,
    value: correction.newValue,
    status: 'recorded',
  };
  return {
    store: {
      corrections: [...store.corrections, correction],
      examples: [...store.examples, example],
      rules: store.rules,
    },
    correction,
    example,
  };
}

export function proposeRuleFromExample(
  store: CorrectionStore,
  input: {
    exampleId: string;
    scope: CorrectionScope;
    author: string;
    at: string;
    reason?: string | null;
  }
): { store: CorrectionStore; rule: ClassificationRule } {
  const example = store.examples.find((item) => item.id === input.exampleId);
  if (!example) throw new Error('example_not_found');
  const correction = store.corrections.find((item) => item.id === example.correctionId);
  if (!correction) throw new Error('correction_not_found');
  if (input.scope === 'general' && !input.reason?.trim()) {
    throw new Error('general_rule_requires_reason');
  }
  const scopeValue =
    input.scope === 'product' ? correction.productId
      : input.scope === 'range' ? correction.range
        : input.scope === 'brand' ? correction.brand
          : input.scope === 'laboratory' ? correction.laboratory
            : null;
  if (input.scope !== 'general' && !scopeValue) throw new Error('scope_value_missing');
  const rule: ClassificationRule = {
    id: nextId('rule', store.rules.length),
    exampleId: example.id,
    scope: input.scope,
    scopeValue,
    field: example.field,
    value: example.value,
    status: 'pending',
    author: input.author,
    at: input.at,
    reason: input.reason ?? null,
  };
  return { store: { ...store, rules: [...store.rules, rule] }, rule };
}

export function decideRule(
  store: CorrectionStore,
  ruleId: string,
  decision: 'approved' | 'inactive' | 'reverted'
): CorrectionStore {
  return {
    ...store,
    rules: store.rules.map((rule) => (rule.id === ruleId ? { ...rule, status: decision } : rule)),
  };
}

function scopeRank(scope: CorrectionScope): number {
  return { product: 5, range: 4, brand: 3, laboratory: 2, general: 1 }[scope];
}

export function matchApprovedRule(
  store: CorrectionStore,
  input: {
    productId?: string | null;
    range?: string | null;
    brand?: string | null;
    laboratory?: string | null;
    field: ClassificationCorrection['field'];
  }
): ClassificationRule | null {
  const approved = store.rules.filter((rule) => rule.status === 'approved' && rule.field === input.field);
  const hits = approved.filter((rule) => {
    if (rule.scope === 'product') return Boolean(input.productId && rule.scopeValue === input.productId);
    if (rule.scope === 'range') return Boolean(input.range && rule.scopeValue === input.range);
    if (rule.scope === 'brand') return Boolean(input.brand && rule.scopeValue === input.brand);
    if (rule.scope === 'laboratory') return Boolean(input.laboratory && rule.scopeValue === input.laboratory);
    return rule.scope === 'general';
  });
  hits.sort((left, right) => scopeRank(right.scope) - scopeRank(left.scope));
  return hits[0] ?? null;
}

export function applyValidatedRules<T extends {
  productId?: string | null;
  range?: string | null;
  brand?: string | null;
  laboratory?: string | null;
  category?: string | null;
  subcategory?: string | null;
  productType?: string | null;
}>(store: CorrectionStore, product: T): T & { appliedRuleId: string | null } {
  const category = matchApprovedRule(store, { ...product, field: 'category' });
  const subcategory = matchApprovedRule(store, { ...product, field: 'subcategory' });
  const productType = matchApprovedRule(store, { ...product, field: 'productType' });
  return {
    ...product,
    category: category?.value ?? product.category ?? null,
    subcategory: subcategory?.value ?? product.subcategory ?? null,
    productType: productType?.value ?? product.productType ?? null,
    appliedRuleId: category?.id ?? subcategory?.id ?? productType?.id ?? null,
  };
}

export function correctionDoesNotTrainExternalModels(): true {
  return true;
}
