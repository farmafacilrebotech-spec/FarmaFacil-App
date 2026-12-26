import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { completeTaxonomyCoverage, completeTaxonomyRows, COMPLETE_TAXONOMY, TAXONOMY_NEEDS } from './taxonomy-complete.ts';
import { listCommercialCategories } from './taxonomy.ts';

describe('complete taxonomy proposal', () => {
  it('covers the 26 official categories without adding new ones', () => {
    const coverage = completeTaxonomyCoverage();
    assert.equal(coverage.officialCategories, 26);
    assert.equal(coverage.proposedCategories, 26);
    assert.deepEqual(coverage.missingOfficial, []);
    assert.deepEqual(coverage.extraCategories, []);
    assert.equal(listCommercialCategories().length, 26);
  });

  it('emits one Excel row per category, subcategory and product type', () => {
    const rows = completeTaxonomyRows();
    assert.ok(rows.length > 150);
    assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
    for (const row of rows) {
      assert.ok(row.category);
      assert.ok(row.subcategory);
      assert.ok(row.productType);
      assert.ok(row.definition);
    }
  });

  it('keeps needs and attributes outside the category list', () => {
    const names = new Set(COMPLETE_TAXONOMY.map((item) => item.name));
    for (const need of TAXONOMY_NEEDS) {
      assert.equal(names.has(need.name), false);
      assert.equal(need.notACategory, true);
    }
  });
});
