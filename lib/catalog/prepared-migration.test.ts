import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  isolatedStaffFixture,
  PREPARED_ORDER,
  prepareMigration,
  syntheticDictionaryFixture,
  withoutIsolatedStaff,
} from './prepared-migration.ts';

// Originales 107–119 de farmafacil_cima_a1. En migrations/ están renumeradas como 162–175.
const root = new URL('../../supabase/prepared/catalog-master/originales/', import.meta.url);

test('la instalación preparada no siembra marcas, cuentas ni la base histórica', () => {
  for (const filename of PREPARED_ORDER) {
    const original = readFileSync(new URL(filename, root), 'utf8');
    const prepared = prepareMigration(filename, original);
    assert.equal(prepared.includes("current_database() <> 'farmafacil_cima_a1'"), false);
    assert.equal(prepared.includes('catalog_prepared_requires_explicit_authorization'), true);
    assert.equal(prepared.includes('catalog_prepared_refuses_shared_database'), true);
    assert.equal(prepared.includes('ff_isolated_staff_accounts'), false);
    assert.equal(prepared.includes("'NUBEL'"), false);
    assert.equal(prepared.includes("'SANIX'"), false);
    assert.equal(readFileSync(new URL(filename, root), 'utf8'), original);
  }
});

test('la migración 118 original conserva el seed y la preparada conserva el ajuste apagado', () => {
  const original = readFileSync(new URL('118_catalog_intelligence_v1.sql', root), 'utf8');
  assert.equal(original.includes("'NUBEL'"), true);
  const prepared = prepareMigration('118_catalog_intelligence_v1.sql', original);
  assert.equal(prepared.includes('auto_on_authorized'), true);
  assert.equal(prepared.includes('values (true, false)'), true);
  assert.equal(prepared.includes('fixtures/synthetic-dictionary.sql'), true);
});

test('los archivos preparados coinciden con el generador', () => {
  const preparedRoot = new URL('../../supabase/prepared/catalog-master/', import.meta.url);
  for (const filename of PREPARED_ORDER) {
    const original = readFileSync(new URL(filename, root), 'utf8');
    const prepared = readFileSync(new URL(filename, preparedRoot), 'utf8');
    assert.equal(prepared, prepareMigration(filename, original));
  }
});

test('las cuentas locales quedan en un fixture que solo acepta la base histórica', () => {
  const original = readFileSync(new URL('111_catalog_master_admin_v1.sql', root), 'utf8');
  const extracted = withoutIsolatedStaff(original).staffSql ?? '';
  const fixture = isolatedStaffFixture(extracted);
  assert.equal(fixture.includes('ff_isolated_staff_lookup'), true);
  assert.equal(fixture.includes('cuentas-locales'), true);
  assert.equal(fixture.includes("current_database() <> 'farmafacil_cima_a1'"), true);
  const dictionary = syntheticDictionaryFixture();
  assert.equal(dictionary.includes('diccionario-sintetico'), true);
  assert.equal(dictionary.includes("current_database() <> 'farmafacil_cima_a1'"), true);
});
