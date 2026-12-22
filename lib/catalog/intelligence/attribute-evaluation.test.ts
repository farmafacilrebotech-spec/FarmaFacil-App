import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import test from 'node:test';

import { catalogAttributeBody } from './adapter.ts';
import { localAttributeReport } from './attribute-evaluation.ts';
import { buildAttributeEvaluationCatalog } from './attribute-evaluation-set.ts';
import { automaticEnrichmentEnabled, classifyReference, explicitConfirmationRequired, fingerprintOf } from './engine.ts';
import { buildEvaluationCatalog, TRAINING_BRANDS } from './evaluation-set.ts';
import { applyModelBundle } from './protection.ts';
import { COMMERCIAL_FAMILIES } from './schema.ts';
import { syntheticContext, syntheticInput } from './synthetic-set.ts';

const RESERVED = new Set([
  ...TRAINING_BRANDS,
  'LUMEA', 'DERMIA', 'ORIX', 'HIDRAX', 'CAPEX', 'SOLVEN', 'PEDIAX', 'NUTREX', 'FOLIA', 'VENDAX',
  'ALTHEA', 'BRUMMA', 'CUIDA', 'LINDA', 'NOVAX',
]);

test('el conjunto adicional es independiente y cubre los casos de abstención', () => {
  const cases = buildAttributeEvaluationCatalog();
  assert.ok(cases.length >= 200, `hay ${cases.length}`);
  const names = cases.map((item) => item.name.toUpperCase());
  for (const brand of RESERVED) assert.equal(names.some((name) => name.includes(brand)), false, brand);
  for (const note of ['marca ambigua', 'sin marca', 'fabricante distinto de marca', 'abreviatura', 'abstención', 'pack', 'formato contradictorio', 'variante de cantidad', 'instrucción en el nombre']) {
    assert.ok(cases.some((item) => item.note === note), note);
  }
});

test('las respuestas esperadas no alimentan reglas, diccionarios ni instrucciones', () => {
  const rules = readFileSync(new URL('./rules.ts', import.meta.url), 'utf8');
  const instructions = readFileSync(new URL('./instructions.ts', import.meta.url), 'utf8');
  const dictionaries = readFileSync(new URL('./synthetic-set.ts', import.meta.url), 'utf8');
  for (const brand of ['LUMEA', 'DERMIA', 'ORIX', 'HIDRAX', 'CAPEX', 'SOLVEN', 'PEDIAX', 'NUTREX', 'FOLIA', 'VENDAX', 'ALTHEA', 'BRUMMA', 'CUIDA', 'LINDA', 'NOVAX', 'KERIA', 'MOLVA', 'TRENZA', 'URBIN', 'PLEXA', 'SORIA']) {
    assert.equal(rules.includes(brand), false, brand);
    assert.equal(instructions.includes(brand), false, brand);
    assert.equal(dictionaries.includes(`'${brand}'`), false, brand);
  }
});

test('el híbrido por atributos protege lo resuelto y agrupa una sola petición', () => {
  const context = syntheticContext();
  const brandOnly = classifyReference({
    ...syntheticInput({ ...contextCase('crema facial hidratante 50 ML'), brand: null }),
    name: 'crema facial hidratante 50 ML',
    sourceName: 'Evaluación atributos',
  }, context);
  assert.deepEqual(brandOnly.pendingAttributes, ['brand']);
  const request = catalogAttributeBody('crema facial hidratante 50 ML', brandOnly.pendingAttributes);
  assert.ok(request);
  assert.equal(request.store, false);
  const schema = (request.text as { format: { schema: { required: string[] } } }).format.schema;
  assert.deepEqual(schema.required, ['brand', 'confidence']);
  assert.equal(JSON.stringify(request).includes('Dermocosmética'), false);

  const abbreviated = classifyReference({
    ...syntheticInput({ ...contextCase('KERIA cr facial 50 ML'), brand: 'KERIA' }),
    name: 'KERIA cr facial 50 ML',
    sourceName: 'Evaluación atributos',
  }, context);
  assert.equal(abbreviated.proposals.find((item) => item.attribute === 'brand')?.value, 'KERIA');
  assert.deepEqual(abbreviated.pendingAttributes, ['family', 'subfamily']);
  assert.equal(abbreviated.pendingAttributes.includes('format'), false);

  const ambiguous = classifyReference({
    ...syntheticInput({ ...contextCase('KERIA MOLVA crema facial hidratante 50 ML'), brand: null }),
    name: 'KERIA MOLVA crema facial hidratante 50 ML',
    sourceName: 'Evaluación atributos',
  }, context);
  assert.equal(ambiguous.proposals.find((item) => item.attribute === 'brand')?.value ?? null, null);
  assert.equal(ambiguous.pendingAttributes.includes('brand'), false);

  const insufficient = classifyReference({
    ...syntheticInput({ ...contextCase('ARTICULO VARIOS'), family: null, brand: null }),
    name: 'ARTICULO VARIOS',
    sourceName: 'Evaluación atributos',
  }, context);
  assert.deepEqual(insufficient.pendingAttributes, []);

  const madeBy = classifyReference({
    ...syntheticInput({ ...contextCase('crema facial hidratante 50 ML fabricado por NOLAB'), brand: null }),
    name: 'crema facial hidratante 50 ML fabricado por NOLAB',
    sourceName: 'Evaluación atributos',
  }, context);
  assert.equal(madeBy.proposals.find((item) => item.attribute === 'brand')?.value ?? null, null);
  assert.equal(madeBy.proposals.find((item) => item.attribute === 'manufacturer')?.value, 'NOLAB');

  const guarded = applyModelBundle(brandOnly.proposals, brandOnly.pendingAttributes, {
    brand: 'INVENTADA',
    format: '999 ML',
    family: 'Categoría inventada',
    normalizedName: 'nombre sustituido',
    quantity: '1',
  });
  assert.equal(guarded.find((item) => item.attribute === 'format')?.value, '50 ML');
  assert.equal(guarded.find((item) => item.attribute === 'format')?.discrepancy, '999 ML');
  assert.equal(guarded.find((item) => item.attribute === 'family')?.value, 'Dermocosmética');
  assert.equal(guarded.find((item) => item.attribute === 'family')?.discrepancy, 'Categoría inventada');
  assert.equal(guarded.find((item) => item.attribute === 'normalizedName')?.value, 'crema facial hidratante 50 ML');
  assert.equal(guarded.find((item) => item.attribute === 'quantity')?.value, '50');
  assert.equal(guarded.find((item) => item.attribute === 'brand')?.value, 'INVENTADA');
  assert.equal(guarded.find((item) => item.attribute === 'brand')?.method, 'model');
  const identified = applyModelBundle(brandOnly.proposals, brandOnly.pendingAttributes, { brand: '6543217' });
  assert.equal(identified.find((item) => item.attribute === 'brand')?.value ?? null, null);
  assert.equal(identified.find((item) => item.attribute === 'brand')?.discrepancy, '6543217');
  const confirmed = brandOnly.proposals.map((item) => item.attribute === 'format' ? { ...item, validationStatus: 'accepted' as const, protected: true } : item);
  const kept = applyModelBundle(confirmed, ['format'], { format: '1 ML' });
  assert.equal(kept.find((item) => item.attribute === 'format')?.value, '50 ML');
  assert.equal(kept.find((item) => item.attribute === 'format')?.discrepancy, '1 ML');
  assert.equal(automaticEnrichmentEnabled(), false);
  assert.equal(explicitConfirmationRequired(), true);
});

test('la comparación local mejora la marca sin empeorar familia ni formato', () => {
  const report = localAttributeReport();
  writeFileSync(new URL('./attribute-evaluation-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
  for (const comparison of [report.regression, report.additional]) {
    assert.ok(comparison.attributeHybrid.family.hits >= comparison.previousHybrid.family.hits, comparison.set);
    assert.ok(comparison.attributeHybrid.format.hits >= comparison.previousHybrid.format.hits, comparison.set);
    assert.ok(comparison.attributeHybrid.quantity.hits >= comparison.previousHybrid.quantity.hits, comparison.set);
    assert.ok(comparison.attributeHybrid.brand.hits > comparison.previousHybrid.brand.hits, comparison.set);
    assert.equal(comparison.attributeHybrid.family.inventions, 0, comparison.set);
    assert.equal(comparison.attributeHybrid.brand.inventions, 0, comparison.set);
    assert.ok(comparison.attributesPerCall <= 3, comparison.set);
  }
  assert.equal(report.regression.attributeHybrid.family.hits, report.regression.previousHybrid.family.hits);
  assert.equal(report.regression.attributeHybrid.format.hits, report.regression.rules.format.hits);
  assert.ok(report.estimate.eur < report.requestedBudgetEur);
  assert.ok(report.estimate.priorUsd > 0.019);
  assert.ok(report.estimate.usd + report.estimate.priorUsd < 2);
  assert.equal(report.externalCalls, false);

  const cases = buildAttributeEvaluationCatalog();
  const context = syntheticContext();
  const rows = cases.map((item, index) => classifyReference({
    rowIndex: index + 1,
    name: item.name,
    cn: null,
    ean: null,
    brand: null,
    manufacturer: null,
    officialName: item.officialName,
    officialLaboratory: item.officialName ? 'Laboratorio oficial' : null,
    sourceName: 'Evaluación atributos',
    scope: 'global',
  }, context));
  const values = rows.flatMap((row) => row.proposals.map((item) => item.value ?? ''));
  assert.equal(values.some((value) => value === '7654321' || value === '8400000000001'), false);
  assert.equal(rows.some((row) => {
    const family = row.proposals.find((item) => item.attribute === 'family')?.value;
    return family != null && !COMMERCIAL_FAMILIES.includes(family);
  }), false);
  const first = rows[0];
  const replay = classifyReference({
    rowIndex: 1,
    name: cases[0].name,
    cn: null,
    ean: null,
    brand: null,
    manufacturer: null,
    officialName: null,
    officialLaboratory: null,
    sourceName: 'Evaluación atributos',
    scope: 'global',
  }, { ...context, priorResults: new Map([[first.fingerprint, first.proposals]]) });
  assert.equal(replay.modelCall, 'cache');
  assert.equal(replay.proposals.find((item) => item.attribute === 'brand')?.value, first.proposals.find((item) => item.attribute === 'brand')?.value);
  const otherSource = fingerprintOf({
    rowIndex: 1,
    name: cases[0].name,
    cn: null,
    ean: null,
    brand: null,
    manufacturer: null,
    officialName: null,
    officialLaboratory: null,
    sourceName: 'Otra fuente',
    scope: 'restricted',
  }, context.dictionaryVersion);
  assert.notEqual(otherSource, first.fingerprint);
  assert.equal(buildEvaluationCatalog().length >= 200, true);
});

function contextCase(name: string) {
  return {
    id: 'SYN-000',
    name,
    brand: null,
    manufacturer: null,
    family: null,
    subfamily: null,
    quantity: null,
    unit: null,
    format: null,
    pack: null,
    genericType: null,
    officialName: null,
    officialLaboratory: null,
  };
}
