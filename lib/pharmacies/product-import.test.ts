/**
 * npm run test:product-import
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { IMPORT_MAX_ROWS } from '../import/spreadsheet.ts';
import { resolveAvailabilityFromStock } from '../catalog/stock-policy.ts';
import {
  buildProductImportPreview,
  buildProductImportReport,
  buildProductDrafts,
  collectImportFieldChanges,
  normalizePersistedPrice,
  pricesEqualForImport,
} from './product-import.ts';
import type { PharmacyProduct } from './products-types.ts';

describe('product-import preview (stock vs vacío)', () => {
  const mapping = {
    name: 0,
    sku: 1,
    ean: 2,
    nationalCode: null,
    brand: 3,
    laboratory: null,
    category: 4,
    sourceFamily: null,
    sourceSubfamily: null,
    description: null,
    price: 5,
    stock: 6,
    minStock: null,
  };

  it('importa stock positivo, cero y no informado; omite solo vacías reales', () => {
    const sheet = {
      headers: ['Producto', 'SKU', 'EAN', 'Marca', 'Categoría', 'PVP', 'Stock'],
      rows: [
        ['Crema A', 'A1', '8411111111111', 'Marca', 'Solar', '10', '5'],
        ['Crema B', 'B1', '8411111111112', 'Marca', 'Solar', '8', '0'],
        ['Crema C', 'C1', '8411111111113', 'Marca', 'Solar', '7', ''],
        ['', '', '', '', '', '', ''],
        ['0', '0', '0', '0', '0', '0', '0'],
      ],
    };

    const preview = buildProductImportPreview(sheet, mapping, []);
    assert.equal(preview.summary.rowsRead, 5);
    assert.equal(preview.summary.rowLimit, IMPORT_MAX_ROWS);
    assert.equal(preview.summary.rowLimitReached, false);
    assert.equal(preview.summary.emptyDiscarded, 2);
    assert.equal(preview.summary.creates, 3);

    const byName = Object.fromEntries(
      preview.rows.map((r) => [r.draft.name, r])
    );
    assert.equal(byName['Crema A'].action, 'create');
    assert.equal(byName['Crema A'].draft.stock, 5);
    assert.equal(byName['Crema A'].draft.stockProvided, true);

    assert.equal(byName['Crema B'].action, 'create');
    assert.equal(byName['Crema B'].draft.stock, 0);
    assert.equal(byName['Crema B'].draft.stockProvided, true);

    assert.equal(byName['Crema C'].action, 'create');
    assert.equal(byName['Crema C'].draft.stock, null);
    assert.equal(byName['Crema C'].draft.stockProvided, false);

    assert.equal(
      resolveAvailabilityFromStock({
        stockProvided: byName['Crema A'].draft.stockProvided,
        stock: byName['Crema A'].draft.stock,
      }),
      'available'
    );
    assert.equal(
      resolveAvailabilityFromStock({
        stockProvided: byName['Crema B'].draft.stockProvided,
        stock: byName['Crema B'].draft.stock,
      }),
      'on_request'
    );
    assert.equal(
      resolveAvailabilityFromStock({
        stockProvided: byName['Crema C'].draft.stockProvided,
        stock: byName['Crema C'].draft.stock,
      }),
      'confirm_with_pharmacy'
    );
  });

  it('reimportación reconoce EAN existente (sin duplicar create)', () => {
    const sheet = {
      headers: ['Producto', 'SKU', 'EAN', 'Marca', 'Categoría', 'PVP', 'Stock'],
      rows: [['Crema A v2', 'A1', '8411111111111', 'Marca', 'Solar', '11', '0']],
    };
    const existing = [
      {
        id: 'p1',
        pharmacyId: 'ph1',
        sku: 'A1',
        ean: '8411111111111',
        nationalCode: null,
        name: 'Crema A',
        description: null,
        brand: 'Marca',
        category: 'Solar',
        sourceFamily: null,
        price: 10,
        stock: 5,
        minStock: 0,
        isActive: true,
        isFeatured: false,
        source: 'import' as const,
        sourceRef: null,
        subcategory: null,
        availabilityStatus: 'available' as const,
        masterCatalogId: null,
        createdAt: '',
        updatedAt: '',
      },
    ];
    const preview = buildProductImportPreview(sheet, mapping, existing);
    assert.equal(preview.summary.creates, 0);
    assert.equal(preview.summary.updates, 1);
    assert.equal(preview.rows[0].matchedProductId, 'p1');
    assert.equal(preview.rows[0].draft.stock, 0);
  });

  it('reimportación reconoce CN sin duplicar', () => {
    const sheet = {
      headers: ['Producto', 'CN', 'PVP'],
      rows: [['3M CLINPRO PASTA DENTAL 90 ML', '190352', '9,15']],
    };
    const mappingCn = {
      name: 0,
      nationalCode: 1,
      price: 2,
      sku: null,
      ean: null,
      brand: null,
      laboratory: null,
      category: null,
      sourceFamily: null,
      sourceSubfamily: null,
      description: null,
      stock: null,
      minStock: null,
    };
    const existing = [
      {
        id: 'aurelia-1',
        pharmacyId: 'ph1',
        sku: null,
        ean: null,
        nationalCode: '190352',
        name: '3M CLINPRO PASTA DENTAL 90 ML',
        description: null,
        brand: null,
        category: null,
        sourceFamily: null,
        price: 9.15,
        stock: 0,
        minStock: 0,
        isActive: true,
        isFeatured: false,
        source: 'import' as const,
        sourceRef: null,
        subcategory: null,
        availabilityStatus: 'available' as const,
        masterCatalogId: null,
        createdAt: '',
        updatedAt: '',
      },
    ];
    const preview = buildProductImportPreview(sheet, mappingCn, existing);
    assert.equal(preview.summary.creates, 0);
    assert.equal(preview.rows[0].action, 'unchanged');
    assert.equal(preview.rows[0].matchedProductId, 'aurelia-1');
  });

  it('PVP con >2 decimales es idempotente tras redondeo numeric(12,2)', () => {
    assert.equal(normalizePersistedPrice(14.036), 14.04);
    assert.equal(normalizePersistedPrice(31.218), 31.22);
    assert.equal(normalizePersistedPrice(16.5165), 16.52);
    assert.equal(normalizePersistedPrice(9.15), 9.15);
    assert.equal(pricesEqualForImport(14.036, 14.04), true);
    assert.equal(pricesEqualForImport(31.218, 31.22), true);
    assert.equal(pricesEqualForImport(16.5165, 16.52), true);
    assert.equal(pricesEqualForImport(9.15, 9.15), true);
    assert.equal(pricesEqualForImport(14.036, 14.05), false);

    const mappingPrice = {
      name: 0,
      nationalCode: 1,
      price: 2,
      sku: null,
      ean: null,
      brand: null,
      laboratory: null,
      category: null,
      sourceFamily: null,
      sourceSubfamily: null,
      description: null,
      stock: null,
      minStock: null,
    };
    const base = (overrides: Partial<PharmacyProduct>): PharmacyProduct => ({
      id: 'p',
      pharmacyId: 'ph1',
      sku: null,
      ean: null,
      nationalCode: null,
      name: 'Producto',
      description: null,
      brand: null,
      category: null,
      sourceFamily: null,
      price: 0,
      stock: 0,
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
      ...overrides,
    });
    const sheet = {
      headers: ['Producto', 'CN', 'PVP'],
      rows: [
        ['PROD A', '100001', '14,036'],
        ['PROD B', '100002', '31,218'],
        ['PROD C', '100003', '16,5165'],
        ['3M CLINPRO PASTA DENTAL 90 ML', '190352', '9,15'],
      ],
    };
    const existing = [
      base({
        id: 'a',
        nationalCode: '100001',
        name: 'PROD A',
        price: 14.04,
      }),
      base({
        id: 'b',
        nationalCode: '100002',
        name: 'PROD B',
        price: 31.22,
      }),
      base({
        id: 'c',
        nationalCode: '100003',
        name: 'PROD C',
        price: 16.52,
      }),
      base({
        id: 'd',
        nationalCode: '190352',
        name: '3M CLINPRO PASTA DENTAL 90 ML',
        price: 9.15,
      }),
    ];
    const preview = buildProductImportPreview(sheet, mappingPrice, existing);
    assert.equal(preview.summary.creates, 0);
    assert.equal(preview.summary.updates, 0);
    assert.equal(preview.summary.unchanged, 4);
    for (const row of preview.rows) {
      assert.equal(row.action, 'unchanged');
      assert.equal(row.changes.length, 0);
      assert.equal(row.draft.price, normalizePersistedPrice(row.draft.price!));
    }
  });

  it('stock 0 explícito actualiza availability available/confirm → on_request', () => {
    const mappingStock = {
      name: 0,
      nationalCode: 1,
      stock: 2,
      price: null,
      sku: null,
      ean: null,
      brand: null,
      laboratory: null,
      category: null,
      sourceFamily: null,
      sourceSubfamily: null,
      description: null,
      minStock: null,
    };
    const product = (
      id: string,
      cn: string,
      name: string,
      availabilityStatus: PharmacyProduct['availabilityStatus']
    ): PharmacyProduct => ({
      id,
      pharmacyId: 'ph1',
      sku: null,
      ean: null,
      nationalCode: cn,
      name,
      description: null,
      brand: null,
      category: null,
      sourceFamily: null,
      price: 10,
      stock: 0,
      minStock: 0,
      isActive: true,
      isFeatured: false,
      source: 'import',
      sourceRef: null,
      subcategory: null,
      availabilityStatus,
      masterCatalogId: null,
      createdAt: '',
      updatedAt: '',
    });

    const sheet = {
      headers: ['Producto', 'CN', 'Stock'],
      rows: [
        ['AVENE CLEANANCE MASCARILLA 40 ML', '1506931', '0'],
        ['YA ON REQUEST', '1506932', '0'],
        ['CONFIRM PREVIO', '1506933', '0'],
      ],
    };
    const existing = [
      product('a', '1506931', 'AVENE CLEANANCE MASCARILLA 40 ML', 'available'),
      product('b', '1506932', 'YA ON REQUEST', 'on_request'),
      product(
        'c',
        '1506933',
        'CONFIRM PREVIO',
        'confirm_with_pharmacy'
      ),
    ];
    const preview = buildProductImportPreview(sheet, mappingStock, existing);
    assert.equal(preview.summary.updates, 2);
    assert.equal(preview.summary.unchanged, 1);

    const avene = preview.rows.find((r) => r.draft.nationalCode === '1506931')!;
    assert.equal(avene.action, 'update');
    const avail = avene.changes.find((c) => c.field === 'availabilityStatus');
    assert.ok(avail);
    assert.equal(avail!.before, 'En stock');
    assert.equal(avail!.after, 'Disponible bajo pedido');
    assert.equal(
      avene.changes.some((c) => c.field === 'stock'),
      false,
      'stock ya era 0: no debe listar cambio numérico'
    );

    const already = preview.rows.find(
      (r) => r.draft.nationalCode === '1506932'
    )!;
    assert.equal(already.action, 'unchanged');
    assert.equal(already.changes.length, 0);

    const confirm = preview.rows.find(
      (r) => r.draft.nationalCode === '1506933'
    )!;
    assert.equal(confirm.action, 'update');
    const confAvail = confirm.changes.find(
      (c) => c.field === 'availabilityStatus'
    );
    assert.ok(confAvail);
    assert.equal(confAvail!.before, 'Consultar disponibilidad');
    assert.equal(confAvail!.after, 'Disponible bajo pedido');
  });

  it('preview expone changes con valor anterior → nuevo', () => {
    const mappingPrice = {
      name: 0,
      nationalCode: 1,
      price: 2,
      sku: null,
      ean: null,
      brand: null,
      laboratory: null,
      category: null,
      sourceFamily: null,
      sourceSubfamily: null,
      description: null,
      stock: null,
      minStock: null,
    };
    const existing: PharmacyProduct[] = [
      {
        id: 'p1',
        pharmacyId: 'ph1',
        sku: null,
        ean: null,
        nationalCode: '190352',
        name: 'CLINPRO',
        description: null,
        brand: null,
        category: null,
        sourceFamily: null,
        price: 9.15,
        stock: 0,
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
    ];
    const sheet = {
      headers: ['Producto', 'CN', 'PVP'],
      rows: [['CLINPRO NUEVO', '190352', '10,50']],
    };
    const preview = buildProductImportPreview(sheet, mappingPrice, existing);
    assert.equal(preview.rows[0].action, 'update');
    const changes = preview.rows[0].changes;
    assert.ok(changes.some((c) => c.field === 'name'));
    const priceChange = changes.find((c) => c.field === 'price');
    assert.ok(priceChange);
    assert.equal(priceChange!.before, '9.15');
    assert.equal(priceChange!.after, '10.5');
    const collected = collectImportFieldChanges(
      preview.rows[0].draft,
      existing[0]
    );
    assert.equal(collected.length, changes.length);
  });

  it('buildProductDrafts distingue stock 0 de stock vacío', () => {
    const drafts = buildProductDrafts(
      {
        headers: ['Producto', 'Stock'],
        rows: [
          ['P1', '0'],
          ['P2', ''],
        ],
      },
      {
        name: 0,
        stock: 1,
        sku: null,
        ean: null,
        nationalCode: null,
        brand: null,
        laboratory: null,
        category: null,
        sourceFamily: null,
        sourceSubfamily: null,
        description: null,
        price: null,
        minStock: null,
      }
    );
    assert.equal(drafts[0].stockProvided, true);
    assert.equal(drafts[0].stock, 0);
    assert.equal(drafts[1].stockProvided, false);
    assert.equal(drafts[1].stock, null);
  });
});

describe('product-import preview (validación errores Aurelia)', () => {
  function stubProduct(
    partial: Partial<PharmacyProduct> & Pick<PharmacyProduct, 'id' | 'name'>
  ): PharmacyProduct {
    return {
      pharmacyId: 'ph1',
      sku: null,
      ean: null,
      nationalCode: null,
      description: null,
      brand: null,
      category: null,
      sourceFamily: null,
      price: 0,
      stock: 0,
      minStock: 0,
      isActive: true,
      isFeatured: false,
      source: 'import',
      sourceRef: null,
      subcategory: null,
      availabilityStatus: 'available',
      masterCatalogId: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      ...partial,
    };
  }

  const mapping = {
    name: 0,
    sku: 1,
    ean: 2,
    nationalCode: 3,
    brand: null,
    laboratory: null,
    category: null,
    sourceFamily: null,
    sourceSubfamily: null,
    description: null,
    price: 4,
    stock: 5,
    minStock: null,
  };

  it('SENSILACER sin ID y 2 CN existentes → review, no create; contadores sin solape', () => {
    const existing = [
      stubProduct({
        id: 'sens-a',
        name: 'SENSILACER GEL DENTAL 125 ML',
        nationalCode: '6611223',
      }),
      stubProduct({
        id: 'sens-b',
        name: 'SENSILACER GEL DENTAL 125 ML',
        nationalCode: '7788990',
      }),
    ];

    const sheet = {
      headers: ['Producto', 'SKU', 'EAN', 'CN', 'PVP', 'Stock'],
      rows: [
        ['Producto OK nuevo', 'QA-AUR-ERR-001', '', '', '5.50', '3'],
        ['Producto OK duplicado SKU', 'QA-AUR-ERR-001', '', '', '6.00', '1'],
        ['SENSILACER GEL DENTAL 125 ML', '', '', '', '8.90', '2'],
        ['PVP negativo', 'SKU-NEG-PVP', '', '', '-1', '1'],
        ['Stock negativo', 'SKU-NEG-STK', '', '', '2', '-4'],
        ['', '', '', '', '', ''],
      ],
    };

    const preview = buildProductImportPreview(sheet, mapping, existing);

    assert.equal(preview.summary.rowsRead, 6);
    assert.equal(preview.summary.emptyDiscarded, 1);
    assert.equal(preview.summary.duplicatesInFile, 1);
    // Solo PVP negativo + stock negativo (duplicado no suma a inválidas).
    assert.equal(preview.summary.invalidRows, 2);
    assert.equal(preview.summary.reviewRows, 1);
    assert.equal(preview.summary.creates, 1);
    assert.equal(preview.summary.updates, 0);

    const sens = preview.rows.find((r) =>
      r.draft.name.toUpperCase().includes('SENSILACER')
    )!;
    assert.equal(sens.action, 'review');
    assert.equal(sens.matchedProductId, null);
    assert.ok(
      sens.issues.some((i) => /mismo nombre|coincidenc/i.test(i.message))
    );

    const creates = preview.rows.filter((r) => r.action === 'create');
    assert.equal(creates.length, 1);
    assert.equal(creates[0].draft.sku, 'QA-AUR-ERR-001');

    const dup = preview.rows.find(
      (r) =>
        r.draft.sku === 'QA-AUR-ERR-001' &&
        r.issues.some((i) => /duplicado/i.test(i.message))
    )!;
    assert.equal(dup.action, 'skip');
  });

  it('sin identificador y un solo homónimo → review (no sobrescribe)', () => {
    const existing = [
      stubProduct({
        id: 'one',
        name: 'Crema Unica Test',
        nationalCode: '1234567',
      }),
    ];
    const preview = buildProductImportPreview(
      {
        headers: ['Producto', 'SKU', 'EAN', 'CN', 'PVP', 'Stock'],
        rows: [['Crema Unica Test', '', '', '', '3', '1']],
      },
      mapping,
      existing
    );
    assert.equal(preview.summary.creates, 0);
    assert.equal(preview.summary.reviewRows, 1);
    assert.equal(preview.rows[0].action, 'review');
  });
});

describe('product-import CAT-17 idempotencia CSV 04 (SKU interno)', () => {
  const DESC = 'Referencia ficticia exclusivamente para STAGING';

  const mappingSku = {
    name: 0,
    sku: 1,
    description: 2,
    price: 3,
    stock: 4,
    minStock: 5,
    ean: null,
    nationalCode: null,
    brand: null,
    laboratory: null,
    category: null,
    sourceFamily: null,
    sourceSubfamily: null,
  };

  /** Réplica mínima del CSV 04 Aurelia (3 refs + 1 vacía). */
  const sheet04 = {
    headers: [
      'Producto',
      'SKU interno',
      'Descripción',
      'PVP',
      'Stock',
      'Stock mínimo',
    ],
    rows: [
      [
        '[PRUEBA QA] Bolsa reutilizable de mostrador',
        'QA-AUR-001',
        DESC,
        '2,50',
        '3',
        '0',
      ],
      [
        '[PRUEBA QA] Neceser vacío de viaje',
        'QA-AUR-002',
        DESC,
        '4,90',
        '0',
        '0',
      ],
      [
        '[PRUEBA QA] Estuche organizador vacío',
        'QA-AUR-003',
        DESC,
        '3,20',
        '0',
        '0',
      ],
      ['', '', '', '', '', ''],
    ],
  };

  function existingFromStagingLike(): PharmacyProduct[] {
    return [
      {
        id: 'aur-1',
        pharmacyId: '16f7daa3-be3b-4572-a9a2-c480d8f896fe',
        sku: 'QA-AUR-001',
        ean: null,
        nationalCode: null,
        name: '[PRUEBA QA] Bolsa reutilizable de mostrador',
        description: DESC,
        brand: null,
        category: null,
        sourceFamily: null,
        price: 2.5,
        stock: 3,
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
      {
        id: 'aur-2',
        pharmacyId: '16f7daa3-be3b-4572-a9a2-c480d8f896fe',
        sku: 'QA-AUR-002',
        ean: null,
        nationalCode: null,
        name: '[PRUEBA QA] Neceser vacío de viaje',
        description: DESC,
        brand: null,
        category: null,
        sourceFamily: null,
        price: 4.9,
        stock: 0,
        minStock: 0,
        isActive: true,
        isFeatured: false,
        source: 'import',
        sourceRef: null,
        subcategory: null,
        availabilityStatus: 'on_request',
        masterCatalogId: null,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'aur-3',
        pharmacyId: '16f7daa3-be3b-4572-a9a2-c480d8f896fe',
        sku: 'QA-AUR-003',
        ean: null,
        nationalCode: null,
        name: '[PRUEBA QA] Estuche organizador vacío',
        description: DESC,
        brand: null,
        category: null,
        sourceFamily: null,
        price: 3.2,
        stock: 0,
        minStock: 0,
        isActive: true,
        isFeatured: false,
        source: 'import',
        sourceRef: null,
        subcategory: null,
        // Persistido como confirm; CSV stock 0 informado → on_request.
        // Tras 1.ª import con sync, debería quedar on_request. Si queda
        // confirm, el preview mostrará cambio de disponibilidad (real).
        availabilityStatus: 'on_request',
        masterCatalogId: null,
        createdAt: '',
        updatedAt: '',
      },
    ];
  }

  it('reimport CSV 04 idéntico → 3 sin cambios, 0 actualizar (CAT-17)', () => {
    const preview = buildProductImportPreview(
      sheet04,
      mappingSku,
      existingFromStagingLike()
    );
    assert.equal(preview.summary.rowsRead, 4);
    assert.equal(preview.summary.emptyDiscarded, 1);
    assert.equal(preview.summary.creates, 0);
    assert.equal(preview.summary.updates, 0);
    assert.equal(preview.summary.unchanged, 3);
    for (const row of preview.rows.filter((r) => r.action !== 'skip')) {
      assert.equal(row.action, 'unchanged');
      assert.equal(row.changes.length, 0);
    }
  });

  it('sin description en identidad (bug CAT-17) → falso update Descripción — → texto', () => {
    const broken = existingFromStagingLike().map((p) => ({
      ...p,
      description: null,
    }));
    const preview = buildProductImportPreview(sheet04, mappingSku, broken);
    assert.equal(preview.summary.updates, 3);
    assert.equal(preview.summary.unchanged, 0);
    for (const row of preview.rows.filter((r) => r.action === 'update')) {
      const desc = row.changes.find((c) => c.field === 'description');
      assert.ok(desc);
      assert.equal(desc!.before, '—');
      assert.equal(desc!.after, DESC);
    }
  });

  it('informe descargable incluye columna changes con anterior → nuevo', () => {
    const broken = existingFromStagingLike().map((p) => ({
      ...p,
      description: null,
    }));
    const preview = buildProductImportPreview(sheet04, mappingSku, broken);
    const report = buildProductImportReport(preview);
    assert.match(report, /\tchanges\t/);
    assert.match(
      report,
      /Descripción: — → Referencia ficticia exclusivamente para STAGING/
    );
    assert.match(report, /updates=3/);
    assert.match(report, /unchanged=0/);
  });

  it('CSV 02 estilo CN: reimport idéntico → unchanged (regresión)', () => {
    const mappingCn = {
      name: 0,
      nationalCode: 1,
      price: 2,
      sku: null,
      ean: null,
      brand: null,
      laboratory: null,
      category: null,
      sourceFamily: null,
      sourceSubfamily: null,
      description: null,
      stock: null,
      minStock: null,
    };
    const sheet = {
      headers: ['Producto', 'CN', 'PVP'],
      rows: [['3M CLINPRO PASTA DENTAL 90 ML', '190352', '9,15']],
    };
    const existing: PharmacyProduct[] = [
      {
        id: 'cn-1',
        pharmacyId: 'ph1',
        sku: null,
        ean: null,
        nationalCode: '190352',
        name: '3M CLINPRO PASTA DENTAL 90 ML',
        description: null,
        brand: null,
        category: null,
        sourceFamily: null,
        price: 9.15,
        stock: 0,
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
    ];
    const preview = buildProductImportPreview(sheet, mappingCn, existing);
    assert.equal(preview.summary.updates, 0);
    assert.equal(preview.summary.unchanged, 1);
  });
});
