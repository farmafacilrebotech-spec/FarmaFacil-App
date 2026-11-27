import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { commercialFlowAllowed } from './commercial-identity.ts';
import { decideNomenclatorRow, type NomenclatorRawRow } from './nomenclator-accessory.ts';

const accessory: NomenclatorRawRow = {
  cn: '487231',
  name: 'SERENITY 80 UNID',
  drugType: '',
  genericName: 'ABSORB INC ORINA NOC ANAT',
  laboratoryCode: '1234',
  laboratoryName: 'CHICCO ESPAÑOLA, S.A.',
  status: 'ALTA',
  listedOn: '2020-01-15',
  contribution: 'NORMAL',
  pvpWithVat: '12,40',
  referencePrice: '11,00',
};

describe('efecto y accesorio del nomenclátor', () => {
  it('identifica el accesorio en alta sin convertirlo en parafarmacia ni en EAN', () => {
    const decision = decideNomenclatorRow(accessory);
    assert.equal(decision.include, true);
    if (!decision.include) return;
    assert.equal(decision.record.regulatoryClass, 'SNS_ACCESSORY');
    assert.equal(decision.record.cn, '487231');
    assert.equal(decision.record.validationStatus, 'pending');
    assert.equal(decision.record.publicationStatus, 'internal');
    assert.equal('ean' in decision.record, false);
    assert.equal(decision.record.financingNotPharmacyPrice.pvpWithVat, '12,40');
    assert.equal(
      commercialFlowAllowed({
        regulatoryClass: 'SNS_ACCESSORY',
        publicationStatus: 'internal',
        legalPublicationGrant: false,
        medicineId: null,
      }),
      false
    );
  });

  it('deja fuera medicamentos, bajas y códigos que no son un CN', () => {
    assert.equal(
      decideNomenclatorRow({ ...accessory, drugType: 'Medicamento Generico' }).include,
      false
    );
    assert.equal(decideNomenclatorRow({ ...accessory, status: 'BAJA GENERAL' }).include, false);
    assert.equal(decideNomenclatorRow({ ...accessory, cn: '84' }).include, false);
    assert.equal(decideNomenclatorRow({ ...accessory, laboratoryName: ' ' }).include, false);
  });
});
