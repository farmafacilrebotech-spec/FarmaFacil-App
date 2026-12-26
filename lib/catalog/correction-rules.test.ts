import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { applyRulesToPayload, productKey, resolveRule, type ClassificationRule } from './correction-rules.ts';

const value = { category: 'Dermocosmética', subcategory: 'Limpieza facial', productType: 'Agua micelar' };
const other = { category: 'Higiene personal', subcategory: 'Baño y ducha', productType: null };
const rule = (input: Partial<ClassificationRule>): ClassificationRule => ({
  id: 'r1', scope: 'brand', scopeValue: 'Marca Ficticia', condition: 'micelar', value, status: 'approved', ...input,
});
const product = { name: 'FF-TEST Solución Micelar', brand: 'MARCA FICTICIA', laboratory: 'Lab Ficticio', category: 'Higiene personal' };

describe('classification rules', () => {
  it('applies only approved rules', () => {
    for (const status of ['pending', 'rejected', 'inactive', 'reverted'] as const) {
      assert.equal(applyRulesToPayload(product, [rule({ status })]).category, 'Higiene personal');
    }
    const applied = applyRulesToPayload(product, [rule({})]) as Record<string, unknown>;
    assert.equal(applied.category, 'Dermocosmética');
    assert.equal(applied.family, 'Agua micelar');
    assert.equal(applied.appliedRuleId, 'r1');
  });

  it('stays inside its scope', () => {
    assert.equal(resolveRule([rule({})], { ...product, brand: 'Otra' }).rule, null);
    assert.equal(resolveRule([rule({})], { ...product, name: 'FF-TEST Champú' }).rule, null);
    assert.equal(resolveRule([rule({ condition: null })], product).rule, null);
    assert.equal(resolveRule([rule({ scope: 'general', scopeValue: null, condition: null })], product).rule, null);
  });

  it('never overwrites a value validated by a person', () => {
    const validated = { ...product, fieldSources: { category: { validated: true } } };
    assert.equal(applyRulesToPayload(validated, [rule({})]).category, 'Higiene personal');
  });

  it('prefers the narrowest scope and does not choose between contradictory rules', () => {
    const exact = rule({ id: 'p', scope: 'product', scopeValue: productKey(product), condition: null, value: other });
    assert.equal(resolveRule([rule({}), exact], product).rule?.id, 'p');
    const conflict = applyRulesToPayload(product, [rule({}), rule({ id: 'r2', value: other })]) as Record<string, unknown>;
    assert.equal(conflict.ruleConflict, true);
    assert.equal(conflict.category, 'Higiene personal');
  });

  it('recognises the same product in a later import', () => {
    assert.equal(productKey(product), productKey({ ...product, name: 'ff-test  solucion micelar' }));
    assert.equal(productKey({ ...product, cn: '123456' }), 'cn:123456');
    assert.equal(productKey({}), null);
  });
});
