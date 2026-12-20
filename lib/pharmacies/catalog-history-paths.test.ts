import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  catalogHistoryBackHref,
  catalogHistoryHref,
  catalogHistorySurfaceFromCatalogVariant,
} from './catalog-history-paths.ts';

const PHARMACY_ID = '745cfe0e-d371-4189-8864-ff576e76ccde';

describe('catalog history paths', () => {
  it('el catálogo embebido de SuperAdmin usa la superficie de plataforma', () => {
    assert.equal(
      catalogHistorySurfaceFromCatalogVariant('embedded'),
      'platform'
    );
    assert.equal(catalogHistorySurfaceFromCatalogVariant('page'), 'tenant');
  });

  it('la farmacia conserva las rutas tenant', () => {
    assert.equal(
      catalogHistoryHref(PHARMACY_ID, 'tenant'),
      `/f/${PHARMACY_ID}/catalogo/historial`
    );
    assert.equal(
      catalogHistoryHref(PHARMACY_ID, 'tenant', {
        ret: 'q=gel&status=active',
      }),
      `/f/${PHARMACY_ID}/catalogo/historial?ret=q%3Dgel%26status%3Dactive`
    );
    assert.equal(
      catalogHistoryHref(PHARMACY_ID, 'tenant', {
        tab: 'imports',
        job: 'job-1',
      }),
      `/f/${PHARMACY_ID}/catalogo/historial?tab=imports&job=job-1`
    );
    assert.equal(
      catalogHistoryBackHref(PHARMACY_ID, 'tenant', 'q=gel'),
      `/f/${PHARMACY_ID}/catalogo?q=gel`
    );
  });

  it('SuperAdmin abre el historial dentro de /farmacias y no del tenant', () => {
    assert.equal(
      catalogHistoryHref(PHARMACY_ID, 'platform'),
      `/farmacias/${PHARMACY_ID}/catalogo/historial`
    );
    assert.equal(
      catalogHistoryHref(PHARMACY_ID, 'platform', { tab: 'imports' }),
      `/farmacias/${PHARMACY_ID}/catalogo/historial?tab=imports`
    );
    assert.equal(
      catalogHistoryBackHref(PHARMACY_ID, 'platform', 'q=gel'),
      `/farmacias/${PHARMACY_ID}?tab=catalogo`
    );
  });
});
