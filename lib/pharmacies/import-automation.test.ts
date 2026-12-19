import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { proposeImportCategory } from './import-category-proposal.ts';
import {
  columnMappingIsConfident,
  headerSignature,
  mappingFromProfile,
  profileFromMapping,
  upsertColumnProfile,
  readColumnProfiles,
} from './import-column-profile.ts';
import { findEquivalence } from './import-equivalences.ts';
import {
  buildProductImportPreview,
  suggestProductColumnMapping,
} from './product-import.ts';

describe('columnas de programas de gestión', () => {
  it('reconoce un Excel original sin plantilla FarmaFácil', () => {
    const headers = [
      'Descripcion',
      'Cod. Nacional',
      'Codigo de barras',
      'Codigo',
      'P.V.P.',
      'Stock actual',
      'Familia',
      'Precio coste',
    ];
    const mapping = suggestProductColumnMapping(headers);
    assert.equal(mapping.name, 0);
    assert.equal(mapping.nationalCode, 1);
    assert.equal(mapping.ean, 2);
    assert.equal(mapping.sku, 3);
    assert.equal(mapping.price, 4);
    assert.equal(mapping.stock, 5);
    assert.equal(mapping.sourceFamily, 6);
    assert.equal(mapping.price == null || mapping.price !== 7, true);
    assert.equal(columnMappingIsConfident(headers, mapping), true);
  });

  it('un archivo que solo trae precio de coste pide revisión', () => {
    const headers = ['Descripcion', 'Precio coste', 'Stock'];
    const mapping = suggestProductColumnMapping(headers);
    assert.equal(mapping.price, null);
    assert.equal(columnMappingIsConfident(headers, mapping), false);
  });

  it('guarda el mapeo y lo reutiliza con el mismo formato', () => {
    const headers = ['Descripcion', 'CN', 'EAN', 'PVP'];
    const mapping = suggestProductColumnMapping(headers);
    const profile = profileFromMapping(headers, mapping);
    const extra = upsertColumnProfile({ titular_full_name: 'Ana' }, profile);
    assert.equal(extra.titular_full_name, 'Ana');
    const restored = mappingFromProfile(headers, readColumnProfiles(extra)[0]);
    assert.equal(restored?.name, 0);
    assert.equal(restored?.nationalCode, 1);
    assert.equal(headerSignature(headers), headerSignature(profile.headers));
  });
});

describe('propuesta de categoría', () => {
  it('usa el maestro cuando la familia es un tipo genérico', () => {
    assert.equal(
      proposeImportCategory({
        sourceFamily: 'Limpieza facial',
        name: 'Limpiador facial suave para piel normal o seca',
      }),
      'Dermocosmética'
    );
  });

  it('la equivalencia guardada prevalece aunque tenga proveedor', () => {
    const hit = findEquivalence('Higiene infantil', null, [
      {
        pharmacyId: 'p1',
        supplierKey: 'COFARES',
        sourceFormat: 'xlsx',
        sourceFamily: 'Higiene infantil',
        sourceSubfamily: null,
        categorySlug: 'bebe_infantil',
        categoryName: 'Bebé e infantil',
      },
    ]);
    assert.equal(hit?.categoryName, 'Bebé e infantil');
    assert.equal(
      proposeImportCategory({
        sourceFamily: 'Higiene infantil',
        equivalences: hit ? [hit] : [],
      }),
      'Bebé e infantil'
    );
  });

  it('la vista previa no pide alta si el CN ya existe', () => {
    const headers = ['Descripcion', 'CN', 'PVP', 'Stock actual', 'Familia'];
    const mapping = suggestProductColumnMapping(headers);
    const preview = buildProductImportPreview(
      {
        headers,
        rows: [['Crema de manos', '654321', '6,50', '2', 'Cuidado facial']],
      },
      mapping,
      [
        {
          id: 'prod-1',
          pharmacyId: 'p1',
          sku: null,
          ean: null,
          nationalCode: '654321',
          name: 'Crema de manos',
          description: null,
          brand: null,
          category: 'Dermocosmética',
          sourceFamily: null,
          price: 5,
          stock: 1,
          minStock: 0,
          isActive: true,
          isFeatured: false,
          source: 'import',
          sourceRef: null,
          subcategory: null,
          availabilityStatus: 'available',
          masterCatalogId: null,
          createdAt: '',
          updatedAt: '',
        },
      ]
    );
    assert.equal(preview.summary.creates, 0);
    assert.equal(preview.summary.updates, 1);
    assert.equal(preview.rows[0]?.draft.category, 'Dermocosmética');
    assert.equal(preview.summary.reviewRows, 0);
  });
});
