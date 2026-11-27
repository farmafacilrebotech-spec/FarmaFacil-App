import assert from 'node:assert/strict';
import test from 'node:test';

import {
  codeRoles,
  formatCatalogDate,
  importStatusLabel,
  parseCatalogDate,
  reviewPurgeAllowed,
  reviewReasons,
  reviewReportCsv,
} from './import-session.ts';

test('la sesión de Hefame pendiente de derechos no se presenta como importada', () => {
  assert.equal(importStatusLabel('validated', 'unreviewed'), 'Analizada, pendiente de derechos');
  assert.equal(importStatusLabel('validated', 'commercial_cleared'), 'Pendiente de confirmación');
  assert.equal(importStatusLabel('analyzed', 'unreviewed'), 'En revisión');
  assert.equal(importStatusLabel('confirmed', 'unreviewed'), 'Importada');
  assert.equal(importStatusLabel('cancelled', 'unreviewed'), 'Cancelada');
  assert.equal(importStatusLabel('draft', 'unreviewed'), 'Borrador');
  assert.equal(importStatusLabel('pending_validation', 'unreviewed'), 'Pendiente de validación');
  assert.equal(importStatusLabel('error', 'unreviewed'), 'Error');
});

test('la revisión de Hefame no se puede vaciar y una cancelación ajena sí', () => {
  assert.equal(reviewPurgeAllowed({ status: 'validated', sourceName: 'Hefame – CRFARMA' }), false);
  assert.equal(reviewPurgeAllowed({ status: 'cancelled', sourceName: 'Hefame – CRFARMA' }), false);
  assert.equal(reviewPurgeAllowed({ status: 'cancelled', sourceName: 'Laboratorio sintético B.1.2' }), true);
  assert.equal(reviewPurgeAllowed({ status: 'validated', sourceName: 'Laboratorio sintético B.1.2' }), false);
});

test('una fecha de catálogo puede quedar en mes o en año', () => {
  assert.deepEqual(parseCatalogDate('2018-02'), { catalogOn: '2018-02-01', precision: 'month' });
  assert.deepEqual(parseCatalogDate('2018'), { catalogOn: '2018-01-01', precision: 'year' });
  assert.deepEqual(parseCatalogDate('2018-02-10'), { catalogOn: '2018-02-10', precision: 'day' });
  assert.equal(formatCatalogDate('2018-02-01', 'month'), 'febrero de 2018');
  assert.equal(formatCatalogDate('2018-01-01', 'year'), '2018');
  assert.equal('error' in parseCatalogDate('2018-02-31'), true);
});

test('separa código original, CN candidato, CN verificado y referencia del proveedor', () => {
  assert.deepEqual(codeRoles({
    decision: 'new',
    sourceCode: '019048',
    cn: '019048',
    supplierRef: 'HF-19',
  }), {
    original: '019048',
    candidate: '019048',
    verified: '',
    supplier: 'HF-19',
  });
  assert.equal(codeRoles({
    decision: 'existing_accessory',
    sourceCode: '400011',
    cn: '400011',
    supplierRef: null,
  }).verified, '400011');
  assert.equal(codeRoles({
    decision: 'identity_conflict',
    sourceCode: '497396',
    cn: '497396',
    supplierRef: null,
  }).candidate, '497396');
});

test('el informe de un conflicto explica el motivo y no trata el candidato como verificado', () => {
  const csv = reviewReportCsv([{
    rowIndex: 12,
    decision: 'identity_conflict',
    sourceCode: '400011',
    cn: '400011',
    ean: null,
    supplierRef: null,
    name: 'ASKINA TOUCH APOSITOS 10X10 CM',
    laboratory: null,
    officialName: 'ASKINA DRESSIL ACTIVE 15X15 CM 3U',
    officialClass: 'SNS_ACCESSORY',
    officialLaboratory: null,
    officialCn: '400011',
    issues: [],
  }]);
  assert.match(csv, /Código original;CN candidato;CN verificado/);
  assert.match(csv, /400011;400011;;/);
  assert.match(csv, /no coincide/);
  assert.equal(reviewReasons({
    rowIndex: 2,
    decision: 'identity_pending',
    sourceCode: null,
    cn: null,
    ean: null,
    supplierRef: null,
    name: 'FLEXIMA 45/15',
    laboratory: null,
    officialName: 'FLEXIMA 45/15-26',
    officialClass: null,
    officialLaboratory: null,
    officialCn: null,
    issues: [],
  })[0]?.includes('rango'), true);
});
