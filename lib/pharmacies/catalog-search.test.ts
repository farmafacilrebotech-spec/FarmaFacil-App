import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildPharmacyCatalogSearchOrFilter,
  normalizePharmacyCatalogSearchTerm,
} from './catalog-search.ts';

describe('buildPharmacyCatalogSearchOrFilter', () => {
  it('incluye nombre, SKU, CN, EAN, marca y categoría', () => {
    const filter = buildPharmacyCatalogSearchOrFilter('  solar ');
    assert.equal(
      filter,
      'name.ilike.%solar%,sku.ilike.%solar%,ean.ilike.%solar%,national_code.ilike.%solar%,brand.ilike.%solar%,category.ilike.%solar%'
    );
  });

  it('acepta categoría parcial y limpia comodines', () => {
    const filter = buildPharmacyCatalogSearchOrFilter('Dermocosm%ética,_');
    assert.equal(
      filter,
      'name.ilike.%Dermocosmética%,sku.ilike.%Dermocosmética%,ean.ilike.%Dermocosmética%,national_code.ilike.%Dermocosmética%,brand.ilike.%Dermocosmética%,category.ilike.%Dermocosmética%'
    );
  });

  it('vacío o solo comodines no filtra', () => {
    assert.equal(buildPharmacyCatalogSearchOrFilter(''), null);
    assert.equal(buildPharmacyCatalogSearchOrFilter('   '), null);
    assert.equal(buildPharmacyCatalogSearchOrFilter('%_, '), null);
  });

  it('normaliza tildes para comparar categoría o nombre', () => {
    assert.equal(
      normalizePharmacyCatalogSearchTerm(' Protección '),
      'proteccion'
    );
    assert.equal(
      normalizePharmacyCatalogSearchTerm('CAPILAR'),
      normalizePharmacyCatalogSearchTerm('capilar')
    );
  });
});
