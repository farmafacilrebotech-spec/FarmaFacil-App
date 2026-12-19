import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  countEffectiveCatalogProducts,
  isProductVisibleInEffectiveCatalog,
} from './tenant-dashboard-catalog.ts';

describe('dashboard effective catalog count', () => {
  it('en catálogo propio no cuenta genéricos retirados y no resta 100 fijo', () => {
    const products = [
      ...Array.from({ length: 100 }, () => ({
        source: 'generic',
        isActive: true,
        stock: 0,
      })),
      ...Array.from({ length: 104 }, (_, i) => ({
        source: 'manual',
        isActive: true,
        stock: i < 97 ? 2 : 0,
      })),
    ];
    const counts = countEffectiveCatalogProducts(products, 'own');
    assert.equal(counts.active, 104);
    assert.equal(counts.availableWithStock, 97);
  });

  it('en catálogo genérico cuenta el maestro visible y no el propio', () => {
    const counts = countEffectiveCatalogProducts(
      [
        { source: 'generic', isActive: true, stock: 1 },
        { source: 'manual', isActive: true, stock: 4 },
        { source: 'generic', isActive: false, stock: 1 },
      ],
      'generic'
    );
    assert.equal(counts.active, 1);
    assert.equal(counts.availableWithStock, 1);
  });

  it('añadir, archivar y reactivar actualiza el efectivo', () => {
    const base = [
      { source: 'import', isActive: true, stock: 3 },
      { source: 'generic', isActive: true, stock: 0 },
    ];
    assert.equal(countEffectiveCatalogProducts(base, 'own').active, 1);
    const added = [...base, { source: 'manual', isActive: true, stock: 1 }];
    assert.equal(countEffectiveCatalogProducts(added, 'own').active, 2);
    const archived = added.map((p, i) =>
      i === 2 ? { ...p, isActive: false } : p
    );
    assert.equal(countEffectiveCatalogProducts(archived, 'own').active, 1);
    const reactivated = archived.map((p, i) =>
      i === 2 ? { ...p, isActive: true } : p
    );
    assert.equal(countEffectiveCatalogProducts(reactivated, 'own').active, 2);
  });

  it('distingue visibilidad por modalidad', () => {
    assert.equal(isProductVisibleInEffectiveCatalog('generic', 'own'), false);
    assert.equal(isProductVisibleInEffectiveCatalog('import', 'own'), true);
    assert.equal(isProductVisibleInEffectiveCatalog('generic', 'generic'), true);
  });
});
