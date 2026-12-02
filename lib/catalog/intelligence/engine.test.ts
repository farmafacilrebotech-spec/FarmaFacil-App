import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { classifyReference, explicitConfirmationRequired, fingerprintOf, replayCached, sourceBlocked, summarizeClassification } from './engine.ts';
import { externalCatalogDecision } from './model.ts';
import {
  buildSyntheticCatalog,
  syntheticContext,
  syntheticInput,
  syntheticQuantity,
} from './synthetic-set.ts';

test('el catálogo Hefame no puede salir hacia un modelo y el externo sigue cerrado', () => {
  assert.equal(sourceBlocked('Hefame – CRFARMA'), true);
  assert.match(externalCatalogDecision({ authorized: false, budgetCents: null, sourceName: 'Conjunto sintético' }).reason, /no está autorizado/);
  assert.match(externalCatalogDecision({ authorized: true, budgetCents: null, sourceName: 'Conjunto sintético' }).reason, /presupuesto/);
  assert.match(externalCatalogDecision({ authorized: true, budgetCents: 100, sourceName: 'Hefame – CRFARMA' }).reason, /Hefame/);
  assert.match(externalCatalogDecision({ authorized: true, budgetCents: 100, sourceName: 'Conjunto sintético' }).reason, /no está conectado/);
  assert.equal(explicitConfirmationRequired(), true);
});

test('el conjunto sintético cubre familias, packs, ambigüedad y abstención sin invenciones', () => {
  const catalog = buildSyntheticCatalog();
  assert.ok(catalog.length >= 100, `hay ${catalog.length} productos`);
  const context = syntheticContext();
  const started = Date.now();
  const rows = catalog.map((item) => classifyReference(syntheticInput(item), context));
  const elapsed = Date.now() - started;
  let familyHits = 0;
  let familyExpected = 0;
  let familyAbstentions = 0;
  let familyAbstentionExpected = 0;
  let subHits = 0;
  let subExpected = 0;
  let brandHits = 0;
  let brandExpected = 0;
  let brandAbstentions = 0;
  let brandAbstentionExpected = 0;
  let formatHits = 0;
  let formatExpected = 0;
  let errors = 0;
  let inventions = 0;

  catalog.forEach((expected, index) => {
    const proposals = rows[index].proposals;
    const value = (attribute: string) => proposals.find((item) => item.attribute === attribute)?.value ?? null;
    const measure = syntheticQuantity(expected);
    const pairs: [string | null, string | null, boolean][] = [
      [expected.family, value('family'), true],
      [expected.subfamily, value('subfamily'), expected.subfamily != null],
      [expected.brand, value('brand'), true],
      [measure.format, value('format'), measure.format != null],
      [expected.pack, value('pack'), expected.pack != null],
      [expected.genericType, value('genericType'), expected.genericType != null],
    ];
    for (const [wanted, got, countsAsLabel] of pairs) {
      if (wanted == null && got != null) inventions += 1;
      if (wanted != null && got !== wanted) errors += 1;
      if (!countsAsLabel) continue;
    }
    if (expected.family) {
      familyExpected += 1;
      if (value('family') === expected.family) familyHits += 1;
    } else {
      familyAbstentionExpected += 1;
      if (value('family') == null) familyAbstentions += 1;
    }
    if (expected.subfamily) {
      subExpected += 1;
      if (value('subfamily') === expected.subfamily) subHits += 1;
    }
    if (expected.brand) {
      brandExpected += 1;
      if (value('brand') === expected.brand) brandHits += 1;
    } else {
      brandAbstentionExpected += 1;
      if (value('brand') == null) brandAbstentions += 1;
    }
    if (measure.format) {
      formatExpected += 1;
      if (value('format') === measure.format) formatHits += 1;
    }
    const unsupported = proposals.filter((item) => (
      item.value
      && item.attribute !== 'normalizedName'
      && item.attribute !== 'inconsistency'
      && item.attribute !== 'abbreviation'
      && item.attribute !== 'genericType'
      && item.method === 'simulated'
    ));
    inventions += unsupported.length;
  });

  const summary = summarizeClassification(rows);
  assert.equal(errors, 0);
  assert.equal(inventions, 0);
  assert.equal(familyHits, familyExpected);
  assert.equal(familyAbstentions, familyAbstentionExpected);
  assert.equal(subHits, subExpected);
  assert.equal(brandHits, brandExpected);
  assert.equal(brandAbstentions, brandAbstentionExpected);
  assert.equal(formatHits, formatExpected);
  assert.ok(summary.needs_model + summary.conflict + summary.rule + summary.known + summary.pending === catalog.length);
  assert.equal(summary.estimatedCents > 0, true);
  assert.ok(elapsed < 2000);
  assert.ok(rows.every((row) => row.proposals.every((item) => item.confidence == null)));
  assert.ok(rows.every((row) => row.proposals.every((item) => item.model == null || item.model === 'simulated-catalog-v1')));
});

test('una caché completa devuelve todos los atributos y una incompleta no sustituye el cálculo', () => {
  const row = buildSyntheticCatalog().find((item) => item.name === 'NUBEL CREMA FACIAL HIDRATANTE 50 ML' && item.family);
  assert.ok(row);
  const context = syntheticContext();
  const first = classifyReference(syntheticInput(row), context);
  assert.equal(replayCached(syntheticInput(row), first.fingerprint, first.proposals.filter((item) => item.attribute === 'normalizedName'), context.observedAt), null);
  const second = classifyReference(syntheticInput(row), {
    ...context,
    priorResults: new Map([[first.fingerprint, first.proposals]]),
  });
  assert.equal(second.reusedPrior, true);
  for (const attribute of ['normalizedName', 'brand', 'family', 'subfamily', 'format', 'quantity', 'unit', 'pack']) {
    assert.equal(
      second.proposals.find((item) => item.attribute === attribute)?.value ?? null,
      first.proposals.find((item) => item.attribute === attribute)?.value ?? null,
      attribute
    );
  }
  assert.ok(second.proposals.filter((item) => item.value).every((item) => item.method === 'prior'));
  const again = classifyReference(syntheticInput(row), context);
  for (const attribute of ['family', 'brand', 'format', 'quantity']) {
    assert.equal(
      again.proposals.find((item) => item.attribute === attribute)?.value ?? null,
      first.proposals.find((item) => item.attribute === attribute)?.value ?? null
    );
  }
});

test('un identificador contradictorio no reutiliza la caché del producto limpio', () => {
  const clean = buildSyntheticCatalog().find((item) => item.name === 'NUBEL CREMA FACIAL HIDRATANTE 50 ML' && item.family);
  const conflict = buildSyntheticCatalog().find((item) => item.name === 'NUBEL CREMA FACIAL HIDRATANTE 50 ML' && item.officialName);
  assert.ok(clean && conflict);
  const context = syntheticContext();
  const cleanRow = classifyReference(syntheticInput(clean), context);
  const conflictInput = syntheticInput(conflict);
  assert.notEqual(fingerprintOf(syntheticInput(clean), context.dictionaryVersion), fingerprintOf(conflictInput, context.dictionaryVersion));
  const reused = classifyReference(conflictInput, {
    ...context,
    priorResults: new Map([[cleanRow.fingerprint, cleanRow.proposals]]),
  });
  assert.equal(reused.reusedPrior, false);
  assert.equal(reused.proposals.find((item) => item.attribute === 'family')?.value ?? null, null);
});

test('la revisión humana no escribe en el maestro', () => {
  const source = readFileSync(new URL('./store.ts', import.meta.url), 'utf8');
  const review = source.slice(source.indexOf('export async function reviewProposals'), source.indexOf('export async function listIntelligenceDictionary'));
  assert.equal(review.includes('ff_catalog_commercial_refs'), false);
  assert.equal(review.includes('publication_status'), false);
  assert.equal(review.includes('ff_catalog_commercial_flow'), false);
  assert.equal(review.includes('proposed_value is not null'), true);
  assert.equal(review.includes('proposed_value ='), false);
  assert.equal(review.includes("method = 'model' and is_protected"), true);
  const insert = source.slice(source.indexOf('insert into public.ff_catalog_intelligence_proposals'), source.indexOf('on conflict (job_id, row_index, attribute)'));
  assert.equal(insert.includes("existing.validation_status = any (array['pending', 'automatic', 'recorded'])"), true);
  assert.equal(insert.includes('existing.fingerprint = $3'), true);
});
