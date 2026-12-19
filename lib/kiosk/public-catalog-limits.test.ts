import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  PUBLIC_CATALOG_BROWSE_LIMIT,
  PUBLIC_CATALOG_MAX_LIMIT,
  PUBLIC_CATALOG_SEARCH_LIMIT,
  resolvePublicCatalogLimit,
} from './public-catalog-limits.ts';

describe('resolvePublicCatalogLimit', () => {
  it('defaults: 60 exploración, 50 búsqueda', () => {
    assert.equal(resolvePublicCatalogLimit({}), PUBLIC_CATALOG_BROWSE_LIMIT);
    assert.equal(PUBLIC_CATALOG_BROWSE_LIMIT, 60);
    assert.equal(
      resolvePublicCatalogLimit({ query: 'sesderma' }),
      PUBLIC_CATALOG_SEARCH_LIMIT
    );
    assert.equal(PUBLIC_CATALOG_SEARCH_LIMIT, 50);
    assert.equal(resolvePublicCatalogLimit({ query: '   ' }), 60);
  });

  it('explícito se respeta con tope 100 y mínimo 1', () => {
    assert.equal(resolvePublicCatalogLimit({ limit: 30 }), 30);
    assert.equal(resolvePublicCatalogLimit({ limit: 500 }), PUBLIC_CATALOG_MAX_LIMIT);
    assert.equal(PUBLIC_CATALOG_MAX_LIMIT, 100);
    assert.equal(resolvePublicCatalogLimit({ limit: 0 }), 1);
    assert.equal(resolvePublicCatalogLimit({ limit: Number.NaN }), 60);
  });
});
