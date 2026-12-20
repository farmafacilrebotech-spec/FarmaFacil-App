import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CARTERA_SHEETS, normalizeHeader, sheetByName } from './sheet-schema.ts';
import { buildSimulatedWorkbook } from './simulated-workbook.ts';
import {
  headersMatchLiteral,
  headersMatchNormalized,
  validateSheetRows,
} from './sheet-validate.ts';

describe('cartera sheet schema', () => {
  it('conserva cabeceras literales y no usa la posición como clave', () => {
    const farmacias = sheetByName('Cartera_Farmacias');
    assert.ok(farmacias);
    assert.equal(farmacias?.headers[0], 'farmacia_id');
    assert.equal(farmacias?.headers.includes('Código postal'), true);
    assert.deepEqual(farmacias?.keyHeaders, ['farmacia_id']);
    const dashboard = sheetByName('Dashboard');
    assert.equal(dashboard?.uso, 'informe');
  });

  it('normaliza solo para comparar', () => {
    assert.equal(normalizeHeader('Código postal'), normalizeHeader('Codigo postal'));
    const sheet = sheetByName('Contactos');
    assert.ok(sheet);
    assert.equal(headersMatchLiteral(sheet!, [...sheet!.headers]), true);
    assert.equal(
      headersMatchNormalized(sheet!, sheet!.headers.map((h) => h.toUpperCase())),
      true
    );
  });

  it('acepta oportunidad sin farmacia_id y detecta duplicados', () => {
    const sheet = sheetByName('Oportunidades');
    assert.ok(sheet);
    const rows = buildSimulatedWorkbook().Oportunidades;
    assert.equal(validateSheetRows(sheet!, rows).length, 0);
    const dup = [...rows, { ...rows[0] }];
    assert.equal(
      validateSheetRows(sheet!, dup).some((issue) => issue.message.includes('duplicado')),
      true
    );
  });

  it('no trata el dashboard como tabla importable', () => {
    const dashboard = CARTERA_SHEETS.find((sheet) => sheet.pestana === 'Dashboard');
    assert.ok(dashboard);
    const issues = validateSheetRows(dashboard!, []);
    assert.equal(issues[0]?.message.includes('no se importa'), true);
  });
});
