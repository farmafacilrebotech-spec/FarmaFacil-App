/**
 * node --experimental-strip-types --test lib/pharmacies/pharmacy-roster.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readSheet } from 'read-excel-file/node';

import {
  missingRosterHeaders,
  reviewPharmacyRoster,
  rosterHeaders,
  rosterRowsFromSheet,
  type PharmacyRosterInput,
} from './pharmacy-roster.ts';
import { pharmacyRosterBytes } from './pharmacy-roster-workbook.ts';

function sample(overrides: Partial<PharmacyRosterInput> = {}): PharmacyRosterInput {
  return {
    name: 'Farmacia Ensayo Norte',
    legal_name: 'Farmacia Ensayo Norte S.L.',
    cif: 'B73915031',
    titular_colegiado: '28199002',
    titular_full_name: 'Carmen Soler Vidal',
    titular_access_email: 'titular.norte@pruebas.farmafacil.solutions',
    official_pharmacy_code: 'FF-ENSAYO-01',
    email: 'pruebas@farmafacil.solutions',
    phone: '910000211',
    web: 'https://pruebas.farmafacil.solutions/norte',
    address_line: 'Calle del Ensayo 21',
    postal_code: '28004',
    city: 'Madrid',
    province: 'Madrid',
    country: 'ES',
    visible_name: 'Farmacia Ensayo Norte',
    schedule: 'Lunes a viernes, 9:00–14:00',
    whatsapp: '910000211',
    welcome_message: 'Farmacia de prueba.',
    primary_color: '#1ABBB3',
    secondary_color: '#0B0B0B',
    commercial_plan: 'Registrada',
    ...overrides,
  };
}

describe('revisión del alta masiva', () => {
  it('acepta una registrada y rechaza piloto, duplicado y formato', () => {
    const reviewed = reviewPharmacyRoster({
      rows: [
        { row: 2, input: sample() },
        { row: 3, input: sample({ name: '', cif: '12', commercial_plan: 'Piloto' }) },
        {
          row: 4,
          input: sample({
            name: 'Farmacia Aurelia',
            cif: '00000903Y',
            official_pharmacy_code: 'QA-00903',
          }),
        },
      ],
      existing: [
        { name: 'Farmacia Aurelia', cif: '00000903Y', officialCode: 'QA-00903' },
      ],
    });
    assert.equal(reviewed[0]?.issues.length, 0);
    assert.ok(reviewed[1]?.issues.some((issue) => issue.field === 'name'));
    assert.ok(reviewed[1]?.issues.some((issue) => issue.field === 'cif'));
    assert.ok(
      reviewed[1]?.issues.some((issue) => issue.field === 'commercial_plan')
    );
    assert.ok(reviewed[2]?.issues.some((issue) => issue.message.includes('nombre')));
    assert.ok(reviewed[2]?.issues.some((issue) => issue.message.includes('CIF')));
  });

  it('el libro usa las mismas columnas y se puede volver a leer', async () => {
    const bytes = pharmacyRosterBytes([sample()]);
    const matrix = await readSheet(Buffer.from(bytes));
    const headers = (matrix[0] ?? []).map((cell) => String(cell ?? ''));
    assert.deepEqual(missingRosterHeaders(headers), []);
    assert.deepEqual(headers, rosterHeaders());
    const rows = rosterRowsFromSheet(
      headers,
      matrix.slice(1).map((row) => row.map((cell) => String(cell ?? '')))
    );
    assert.equal(rows[0]?.input.name, 'Farmacia Ensayo Norte');
    assert.equal(rows[0]?.input.cif, 'B73915031');
    assert.equal(rows[0]?.input.commercial_plan, 'Registrada');
  });
});
