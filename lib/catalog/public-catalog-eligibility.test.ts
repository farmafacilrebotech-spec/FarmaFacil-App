import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isPendingCategory,
  isProductExcludedFromPublicCatalog,
  nameLooksLikeRxMedicine,
} from './public-catalog-eligibility.ts';

describe('isProductExcludedFromPublicCatalog', () => {
  it('excluded_medicine siempre excluido (camino principal)', () => {
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'Sérum hidratante',
        category: 'Dermocosmética',
        classificationStatus: 'excluded_medicine',
      }),
      true
    );
  });

  it('pending_classification sin categoría → excluido', () => {
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'Producto X',
        category: null,
        classificationStatus: 'pending_classification',
      }),
      true
    );
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'Producto X',
        category: '  ',
        classificationStatus: 'pending_classification',
      }),
      true
    );
  });

  it('pending_classification CON categoría de familia sigue visible', () => {
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'Sesderma Hidraderm crema facial',
        category: 'Dermocosmética',
        classificationStatus: 'pending_classification',
      }),
      false
    );
  });

  it('categoría «pendiente» excluye aunque no haya status', () => {
    assert.equal(isPendingCategory('Pendiente de clasificar'), true);
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'Algo',
        category: 'Pendiente de clasificar',
        classificationStatus: null,
      }),
      true
    );
  });

  it('ÁCIDO FUSÍDICO sin categoría ni status se excluye por heurística', () => {
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'ÁCIDO FUSÍDICO ISDIN 20 mg/g crema',
        category: null,
        classificationStatus: null,
      }),
      true
    );
  });

  it('parafarmacia clasificada normal NO se excluye', () => {
    for (const name of [
      'Sesderma Salises gel limpiador',
      'ISDIN Fotoprotector Fusion Water SPF50',
      'Vichy Mineral 89 sérum',
      'Crema de manos hidratante 75 ml',
      'Ibuprofeno', // sin dosis no dispara la heurística de nombre
    ]) {
      assert.equal(
        isProductExcludedFromPublicCatalog({
          name,
          category: 'Dermocosmética',
          classificationStatus: 'classified',
        }),
        false,
        name
      );
    }
  });

  it('classified + null status con nombre normal visible', () => {
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'Cepillo dental suave',
        category: 'Salud bucodental',
      }),
      false
    );
  });
});

describe('nameLooksLikeRxMedicine', () => {
  it('detecta principios activos Rx y dosis', () => {
    assert.equal(nameLooksLikeRxMedicine('Acido fusidico 2% crema'), true);
    assert.equal(nameLooksLikeRxMedicine('AMOXICILINA 500 mg'), true);
    assert.equal(nameLooksLikeRxMedicine('Ibuprofeno 600 mg comprimidos'), true);
    assert.equal(nameLooksLikeRxMedicine('Mupirocina 20 mg/g pomada'), true);
  });

  it('mg/g + forma farmacéutica', () => {
    assert.equal(nameLooksLikeRxMedicine('Algo activo 10 mg/g crema'), true);
    assert.equal(nameLooksLikeRxMedicine('Algo activo 10 mg/g'), false);
  });

  it('EFG y sólidos orales con dosis (ALOCARE / CAT elegibilidad)', () => {
    assert.equal(
      nameLooksLikeRxMedicine('ALOCARE EFG 1 mg 28 COMPRIMIDOS RECUBIERTOS'),
      true
    );
    assert.equal(
      nameLooksLikeRxMedicine('ALOCARE EFG 1 mg 98 COMPRIMIDOS RECUBIERTOS'),
      true
    );
    assert.equal(
      nameLooksLikeRxMedicine(
        'OLANZAPINA CANTABRIA EFG 5 mg 28 COMPRIMIDOS BUCODISPERSABLES'
      ),
      true
    );
    assert.equal(
      isProductExcludedFromPublicCatalog({
        name: 'ALOCARE EFG 1 mg 28 COMPRIMIDOS RECUBIERTOS',
        category: null,
        classificationStatus: null,
      }),
      true
    );
    // Parafarmacia con «mg» en nombre cosmético sin forma oral → no Rx.
    assert.equal(
      nameLooksLikeRxMedicine('Crema facial vitamina C 15 mg antioxidante'),
      false
    );
  });

  it('vacío / null → false', () => {
    assert.equal(nameLooksLikeRxMedicine(''), false);
    assert.equal(nameLooksLikeRxMedicine(null), false);
    assert.equal(nameLooksLikeRxMedicine(undefined), false);
  });
});
