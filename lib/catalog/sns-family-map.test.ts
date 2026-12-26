import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { progressiveClassificationPlan } from './master-classification-plan.ts';
import { matchSnsFamily } from './sns-family-map.ts';

const families = JSON.parse(readFileSync(new URL('./fixtures/sns-families-20261226.json', import.meta.url), 'utf8')) as Array<{ family: string; count: number }>;

test('every SNS family has one place in the tree or goes to human review', () => {
  assert.equal(families.length, 114);
  assert.equal(families.reduce((sum, item) => sum + item.count, 0), 4675);
  const review = families.filter((item) => !matchSnsFamily(item.family));
  assert.deepEqual(review.map((item) => item.family).sort(), ['DEPOSITO IRRIGADOR', 'INHALADOR', 'IRRIGADOR COMPLETO', 'TUBO IRRIGADOR']);
  assert.equal(review.reduce((sum, item) => sum + item.count, 0), 5);
  assert.equal(matchSnsFamily('ABSORB INC ORINA SUP-NOC RECT')?.productType, 'Absorbente rectangular');
  assert.equal(matchSnsFamily('GASA ALGODON HIDROFILO NO ESTERIL')?.productType, 'Gasas no estériles');
  assert.equal(matchSnsFamily(null), null);
});

test('plan groups do not overlap and leave nothing for AI', () => {
  const plan = progressiveClassificationPlan();
  assert.equal(plan.groups.reduce((sum, group) => sum + group.count, 0), 46771);
  assert.equal(plan.aiCandidates, 0);
});
