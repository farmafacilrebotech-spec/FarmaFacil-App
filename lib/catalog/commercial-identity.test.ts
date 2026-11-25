import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { MASTER_CATALOG_EXPECTED_COUNT, validateMasterCatalogLocal } from './master-catalog.ts';
import { CommercialCatalogStore } from './commercial-catalog-store.ts';
import {
  COMMERCIAL_ENTRYPOINTS,
  CommercialIdentityError,
  acceptBarcode,
  assertPublicationAttempt,
  classFromReceta,
  classifyWithoutCimaMatch,
  commercialFlowAllowed,
  sourceByCode,
} from './commercial-identity.ts';

const platform = { kind: 'platform' as const, canRead: true, canWrite: true };

describe('reglas regulatorias', () => {
  it('receta true es prescripción, false es OTC y null es desconocido', () => {
    assert.equal(classFromReceta(true), 'PRESCRIPTION');
    assert.equal(classFromReceta(false), 'OTC');
    assert.equal(classFromReceta(null), 'UNKNOWN');
  });

  it('la ausencia de CIMA no clasifica parafarmacia', () => {
    assert.equal(classifyWithoutCimaMatch({ explicitParapharmacy: false }), 'UNKNOWN');
    assert.equal(
      classifyWithoutCimaMatch({ explicitParapharmacy: true }),
      'PARAPHARMACY'
    );
  });

  it('no fabrica un EAN a partir de un CN', () => {
    assert.throws(
      () => acceptBarcode('700693'),
      (error: unknown) =>
        error instanceof CommercialIdentityError &&
        error.code === 'ean_must_not_be_synthesized_from_cn'
    );
    assert.equal(acceptBarcode('8470007006938'), '8470007006938');
  });

  it('CIMA conserva la prioridad regulatoria y abre conflicto', () => {
    assert.equal(sourceByCode('cima').priority < sourceByCode('excel').priority, true);
    assert.equal(sourceByCode('cima').reuseRights, 'internal_only_attribution_required');
  });
});

describe('repositorio de identidad comercial', () => {
  it('los 100 FF-GEN siguen intactos en el artefacto local', () => {
    const result = validateMasterCatalogLocal();
    assert.equal(result.ok, true, result.errors.join('; '));
    assert.equal(result.count, MASTER_CATALOG_EXPECTED_COUNT);
  });

  it('el mismo CN no crea una segunda referencia', () => {
    const store = new CommercialCatalogStore();
    const first = store.register(platform, {
      cn: '700693',
      nregistro: '42956',
      displayName: 'A.A.S. 500 mg, 20 comprimidos',
      source: 'cima',
      receta: false,
    });
    const second = store.register(platform, {
      cn: '700693',
      nregistro: '42956',
      displayName: 'Otro nombre',
      source: 'excel',
      receta: false,
    });
    assert.equal(second.id, first.id);
    assert.equal(
      store.identifiers.filter((identifier) => identifier.scheme === 'cn').length,
      1
    );
    assert.equal(
      store.identifiers.some((identifier) => identifier.scheme === 'ean'),
      false
    );
  });

  it('dos presentaciones del mismo medicamento tienen identidad distinta', () => {
    const store = new CommercialCatalogStore();
    const small = store.register(platform, {
      cn: '700693',
      nregistro: '42956',
      displayName: 'A.A.S. 500 mg, 20 comprimidos',
      source: 'cima',
      receta: false,
      dose: '500 mg',
      pharmaceuticalForm: 'COMPRIMIDO',
    });
    const large = store.register(platform, {
      cn: '700700',
      nregistro: '42956',
      displayName: 'A.A.S. 500 mg, 40 comprimidos',
      source: 'cima',
      receta: false,
    });
    assert.notEqual(small.id, large.id);
    assert.equal(small.medicineId, large.medicineId);
    assert.equal(store.medicines.size, 1);
    const nregistros = store.identifiers.filter(
      (identifier) => identifier.scheme === 'aemps_nregistro'
    );
    assert.equal(nregistros.length, 1);
    assert.equal(nregistros[0]?.value, '42956');
    assert.notEqual(nregistros[0]?.value, '700693');
  });

  it('una referencia se vincula a dos farmacias con precio y stock propios', () => {
    const store = new CommercialCatalogStore();
    const ref = store.register(platform, {
      cn: 'FF-SYN-1',
      displayName: 'Crema de manos sintética',
      source: 'excel',
      explicitParapharmacy: true,
      genericTypeId: 'FF-GEN-022',
      ean: '8400000000017',
    });
    assert.equal(ref.regulatoryClass, 'PARAPHARMACY');
    assert.equal(ref.genericTypeId, 'FF-GEN-022');
    store.addPharmacyProduct({
      id: 'prod-a',
      pharmacyId: 'pha-a',
      name: 'Crema',
      price: 4.5,
      stock: 3,
      commercialRefId: null,
    });
    store.addPharmacyProduct({
      id: 'prod-b',
      pharmacyId: 'pha-b',
      name: 'Crema',
      price: 6,
      stock: 20,
      commercialRefId: null,
    });
    store.bindToPharmacy(platform, {
      pharmacyId: 'pha-a',
      commercialRefId: ref.id,
      pharmacyProductId: 'prod-a',
    });
    store.bindToPharmacy(platform, {
      pharmacyId: 'pha-b',
      commercialRefId: ref.id,
      pharmacyProductId: 'prod-b',
    });
    const pharmacyA = { kind: 'pharmacy' as const, pharmacyId: 'pha-a', permissions: ['catalog.view'] as const };
    const pharmacyB = { kind: 'pharmacy' as const, pharmacyId: 'pha-b', permissions: ['catalog.view'] as const };
    assert.equal(store.readProduct(pharmacyA, 'prod-a')?.price, 4.5);
    assert.equal(store.readProduct(pharmacyA, 'prod-a')?.stock, 3);
    assert.equal(store.readProduct(pharmacyB, 'prod-b')?.price, 6);
    assert.equal(store.readProduct(pharmacyA, 'prod-b'), null);
    assert.equal(store.readProduct(pharmacyB, 'prod-a'), null);
    assert.ok(store.readRef(pharmacyA, ref.id));
    assert.ok(store.readRef(pharmacyB, ref.id));
    assert.equal(store.readRef({ kind: 'anonymous' }, ref.id), null);
  });

  it('UNKNOWN, OTC y prescripción no entran en el flujo comercial', () => {
    const store = new CommercialCatalogStore();
    const unknown = store.register(platform, {
      cn: 'FF-SYN-2',
      displayName: 'Producto sin clasificar',
      source: 'excel',
    });
    const otc = store.register(platform, {
      cn: '700693',
      nregistro: '42956',
      displayName: 'Presentación sintética sin receta',
      source: 'cima',
      receta: false,
    });
    const prescription = store.register(platform, {
      cn: '686580',
      nregistro: '42991',
      displayName: 'Presentación sintética con receta',
      source: 'cima',
      receta: true,
    });
    for (const ref of [unknown, otc, prescription]) {
      assert.equal(commercialFlowAllowed(ref), false);
      assert.throws(
        () => store.tryPublish(ref.id),
        (error: unknown) =>
          error instanceof CommercialIdentityError &&
          error.code === 'regulatory_class_not_publishable'
      );
      assert.throws(
        () => store.tryExposeToCustomers(platform, 'pha-a', ref.id),
        (error: unknown) =>
          error instanceof CommercialIdentityError &&
          error.code === 'commercial_flow_blocked'
      );
    }
    assert.equal(unknown.regulatoryClass, 'UNKNOWN');
    assert.equal(otc.regulatoryClass, 'OTC');
    assert.equal(prescription.regulatoryClass, 'PRESCRIPTION');
  });

  it('la parafarmacia tampoco se publica mientras el candado jurídico sigue cerrado', () => {
    const store = new CommercialCatalogStore();
    const ref = store.register(platform, {
      cn: 'FF-SYN-3',
      displayName: 'Gel sintético',
      source: 'pharmacy',
      explicitParapharmacy: true,
    });
    assert.throws(
      () =>
        assertPublicationAttempt({
          regulatoryClass: ref.regulatoryClass,
          publicationStatus: ref.publicationStatus,
          legalPublicationGrant: ref.legalPublicationGrant,
          medicineId: ref.medicineId,
        }),
      (error: unknown) =>
        error instanceof CommercialIdentityError && error.code === 'publication_locked'
    );
    assert.equal(commercialFlowAllowed(ref), false);
  });

  it('conserva la fuente y registra el conflicto si Excel contradice a CIMA', () => {
    const store = new CommercialCatalogStore();
    const ref = store.register(platform, {
      cn: '700693',
      nregistro: '42956',
      displayName: 'Presentación sintética',
      source: 'cima',
      receta: true,
      observedAt: '2026-11-25T06:00:00.000Z',
    });
    store.observeClass(platform, ref.id, {
      class: 'PARAPHARMACY',
      source: 'excel',
      observedAt: '2026-11-25T07:00:00.000Z',
    });
    assert.equal(ref.regulatoryClass, 'PRESCRIPTION');
    assert.equal(ref.validationStatus, 'conflict');
    assert.equal(store.conflicts.length, 1);
    assert.equal(store.facts.length, 2);
    assert.equal(store.facts[0]?.source, 'cima');
    assert.equal(store.facts[1]?.source, 'excel');
  });
});

describe('migración 107 y entradas existentes', () => {
  const sql = readFileSync(
    join(process.cwd(), 'supabase/migrations/107_catalog_commercial_identity_v1.sql'),
    'utf8'
  );

  it('no reescribe el maestro genérico, el surtido ni las RPC de kiosko y QR', () => {
    assert.equal(/alter table public\.pharmacy_products/i.test(sql), false);
    assert.equal(/update public\.ff_master_catalog_products/i.test(sql), false);
    assert.equal(/delete from public\.ff_master_catalog_products/i.test(sql), false);
    assert.equal(/ff_public_catalog_list_v1/i.test(sql), false);
    assert.equal(/ff_kiosk_create_order_v1/i.test(sql), false);
    assert.equal(/grant .+ to anon/i.test(sql), false);
    assert.match(sql, /ff_catalog_ref_publication_locked_chk/);
    assert.match(sql, /commercial_flow_blocked/);
  });

  it('deja constancia de los puntos de entrada aún sin cablear', () => {
    assert.equal(COMMERCIAL_ENTRYPOINTS.length, 5);
    assert.equal(
      COMMERCIAL_ENTRYPOINTS.every((entry) => entry.wiredToCommercialGuard === false),
      true
    );
  });
});
