/**
 * Reutilización de correcciones manuales del SuperAdmin.
 * Una corrección queda como ejemplo. Solo una regla aprobada, con alcance, cambia
 * importaciones posteriores, y nunca pisa un valor validado por una persona.
 */

import { foldTaxonomy } from './master-taxonomy.ts';

export type RuleScope = 'product' | 'range' | 'brand' | 'laboratory' | 'general';
export type RuleStatus = 'pending' | 'approved' | 'rejected' | 'inactive' | 'reverted';

export type ClassificationValue = {
  category: string | null;
  subcategory: string | null;
  productType: string | null;
};

export type ClassificationRule = {
  id: string;
  scope: RuleScope;
  scopeValue: string | null;
  condition: string | null;
  value: ClassificationValue;
  status: RuleStatus;
};

type Payload = Record<string, unknown>;

const PRIORITY: Record<RuleScope, number> = { product: 5, range: 4, brand: 3, laboratory: 2, general: 1 };
const FIELDS = ['category', 'subcategory', 'family'] as const;

function text(value: unknown): string | null {
  const clean = String(value ?? '').trim();
  return clean || null;
}

export function classificationOf(payload: Payload): ClassificationValue {
  return { category: text(payload.category), subcategory: text(payload.subcategory), productType: text(payload.family) };
}

export function sameClassification(left: ClassificationValue, right: ClassificationValue): boolean {
  return left.category === right.category && left.subcategory === right.subcategory && left.productType === right.productType;
}

/** Identidad estable entre importaciones: CN, EAN, referencia del laboratorio o nombre con marca. */
export function productKey(payload: Payload): string | null {
  if (text(payload.cn)) return `cn:${text(payload.cn)}`;
  if (text(payload.ean)) return `ean:${text(payload.ean)}`;
  const owner = foldTaxonomy(text(payload.laboratory) ?? text(payload.brand) ?? '');
  if (text(payload.supplierRef) && owner) return `ref:${owner}:${text(payload.supplierRef)!.toLowerCase()}`;
  const name = foldTaxonomy(text(payload.name) ?? '');
  return name ? `name:${owner}:${name}` : null;
}

function containsWords(name: string, condition: string | null): boolean {
  const words = foldTaxonomy(condition ?? '').split(' ').filter(Boolean);
  const available = new Set(foldTaxonomy(name).split(' '));
  return words.length > 0 && words.every((word) => available.has(word));
}

export function ruleMatches(rule: ClassificationRule, payload: Payload): boolean {
  if (rule.status !== 'approved') return false;
  const name = text(payload.name) ?? '';
  const same = (value: unknown) => Boolean(rule.scopeValue) && foldTaxonomy(text(value) ?? '') === foldTaxonomy(rule.scopeValue!);
  const conditionMet = !rule.condition || containsWords(name, rule.condition);
  if (rule.scope === 'product') return rule.scopeValue === productKey(payload);
  if (rule.scope === 'range') return containsWords(name, rule.scopeValue) && conditionMet;
  if (!rule.condition || !conditionMet) return false;
  if (rule.scope === 'brand') return same(payload.brand);
  if (rule.scope === 'laboratory') return same(payload.laboratory);
  return rule.scope === 'general';
}

export function resolveRule(rules: ClassificationRule[], payload: Payload): { rule: ClassificationRule | null; conflict: boolean } {
  const hits = rules.filter((rule) => ruleMatches(rule, payload));
  if (!hits.length) return { rule: null, conflict: false };
  const top = Math.max(...hits.map((rule) => PRIORITY[rule.scope]));
  const best = hits.filter((rule) => PRIORITY[rule.scope] === top);
  if (best.some((rule) => !sameClassification(rule.value, best[0]!.value))) return { rule: null, conflict: true };
  return { rule: best[0]!, conflict: false };
}

export function applyRulesToPayload<T extends Payload>(payload: T, rules: ClassificationRule[]): T {
  const { appliedRuleId: _rule, ruleConflict: _conflict, ...rest } = payload;
  const base = rest as unknown as T;
  const sources = (payload.fieldSources as Record<string, { validated?: boolean }> | undefined) ?? {};
  if (FIELDS.some((field) => sources[field]?.validated)) return base;
  const { rule, conflict } = resolveRule(rules, payload);
  if (conflict) return { ...base, ruleConflict: true };
  if (!rule) return base;
  const source = { source: 'normalized', method: 'deterministic', confidence: 1, locator: `Regla validada ${rule.id}` };
  return {
    ...base,
    category: rule.value.category,
    subcategory: rule.value.subcategory,
    family: rule.value.productType,
    categoryProposal: null,
    subcategoryProposal: null,
    familyProposal: null,
    categoryOrigin: 'Regla validada por SuperAdmin',
    appliedRuleId: rule.id,
    fieldSources: { ...sources, category: source, subcategory: source, family: source },
  };
}
