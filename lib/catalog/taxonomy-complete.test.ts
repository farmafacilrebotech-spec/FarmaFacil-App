import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { completeTaxonomyCoverage, completeTaxonomyRows, COMPLETE_TAXONOMY, TAXONOMY_DECISIONS, TAXONOMY_NEEDS } from './taxonomy-complete.ts';
import { MASTER_TAXONOMY, foldTaxonomy } from './master-taxonomy.ts';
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

  it('includes every current Maestro type once and says where it is today', () => {
    const rows = completeTaxonomyRows();
    for (const entry of MASTER_TAXONOMY) {
      const found = rows.filter((row) => foldTaxonomy(row.productType) === foldTaxonomy(entry.family));
      assert.equal(found.length, 1, entry.family);
      assert.equal(found[0]!.currentLocation, `${entry.category} / ${entry.subcategory}`);
      assert.notEqual(found[0]!.status, 'Propuesto');
    }
    assert.equal(rows.filter((row) => row.status !== 'Propuesto').length, MASTER_TAXONOMY.length);
  });

  it('has no repeated product types and asks only about types that exist', () => {
    const names = completeTaxonomyRows().map((row) => foldTaxonomy(row.productType));
    assert.equal(new Set(names).size, names.length);
    for (const decision of TAXONOMY_DECISIONS) {
      for (const name of decision.types) assert.ok(names.includes(foldTaxonomy(name)), name);
    }
  });
});
