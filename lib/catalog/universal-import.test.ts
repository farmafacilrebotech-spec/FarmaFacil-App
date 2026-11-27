import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { inspectSpreadsheetBytes } from '../import/parse-file.ts';
import { parseCsvText, workbookHasMacro } from '../import/spreadsheet.ts';
import {
  gtinCheckDigitOk,
  indexKnown,
  masterProjection,
  planConfirmation,
  suggestUniversalMapping,
  validateUniversalSheet,
  type KnownReference,
} from './universal-import.ts';
import type { ParsedSpreadsheet } from '../import/spreadsheet.ts';

const CIMA_ID = '11111111-1111-4111-8111-111111111111';
const ACCESSORY_ID = '22222222-2222-4222-8222-222222222222';
const UNKNOWN_ID = '33333333-3333-4333-8333-333333333333';

const knownRows: KnownReference[] = [
  { id: CIMA_ID, name: 'PARACETAMOL 1 G COMPRIMIDOS', regulatoryClass: 'OTC', cn: '654321', ean: null },
  { id: ACCESSORY_ID, name: 'MODERMA FLEX ABIERTA', regulatoryClass: 'SNS_ACCESSORY', cn: '400011', ean: null },
  { id: UNKNOWN_ID, name: 'CREMA EJEMPLO SINTETICA', regulatoryClass: 'UNKNOWN', cn: '123456', ean: '4006381333931' },
];

function sheet(headers: string[], rows: string[][]): ParsedSpreadsheet {
  return { headers, rows };
}

function validEan(body: string): string {
  const digits = body.split('').map(Number);
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    const fromRight = digits.length - 1 - index;
    sum += digits[fromRight] * (index % 2 === 0 ? 3 : 1);
  }
  return `${body}${(10 - (sum % 10)) % 10}`;
}

describe('importador universal', () => {
  const eanWithZero = validEan('0847000123456');
  const otherEan = validEan('8400000000012');
  const thirdEan = validEan('8400000000029');

  it('acepta un EAN con ceros iniciales y rechaza uno inválido', () => {
    assert.equal(eanWithZero.startsWith('0'), true);
    assert.equal(gtinCheckDigitOk(eanWithZero), true);
    assert.equal(gtinCheckDigitOk('123'), false);
    assert.equal(gtinCheckDigitOk('4006381333931'), true);
  });

  it('lee CSV con coma, punto y coma y tabulador sin perder ceros', () => {
    const comma = parseCsvText(`Nombre,EAN\nCrema,${eanWithZero}\n`);
    const semicolon = parseCsvText(`Nombre;EAN\nCrema;${eanWithZero}\n`);
    const tab = parseCsvText(`Nombre\tEAN\nCrema\t${eanWithZero}\n`);
    assert.equal(comma.rows[0][1], eanWithZero);
    assert.equal(semicolon.rows[0][1], eanWithZero);
    assert.equal(tab.rows[0][1], eanWithZero);
  });

  it('propone columnas con nombres distintos y separa fabricante de laboratorio', () => {
    const mapping = suggestUniversalMapping([
      'Cod. Nacional',
      'Codigo de barras',
      'Articulo',
      'Marca comercial',
      'Fabricante',
      'Laboratorio',
      'Subfamilia',
      'Familia',
      'PVP',
      'Existencias',
    ]);
    assert.equal(mapping.nationalCode, 0);
    assert.equal(mapping.ean, 1);
    assert.equal(mapping.name, 2);
    assert.equal(mapping.brand, 3);
    assert.equal(mapping.manufacturer, 4);
    assert.equal(mapping.laboratory, 5);
    assert.equal(mapping.subfamily, 6);
    assert.equal(mapping.family, 7);
    assert.equal(mapping.price, 8);
    assert.equal(mapping.stock, 9);
  });

  it('clasifica medicamentos, accesorios, altas, duplicados y conflictos sin mezclar precio en el maestro', () => {
    const headers = ['Codigo Nacional', 'EAN', 'Nombre comercial', 'Marca', 'Precio', 'Stock', 'Clasificacion', 'Referencia'];
    const rows = [
      ['654321', '', 'PARACETAMOL 1 G COMPRIMIDOS', 'Lab', '3,50', '4', '', ''],
      ['400011', '', 'MODERMA FLEX ABIERTA', '', '12', '1', '', ''],
      ['', eanWithZero, 'Aceite sintetico FF', 'Marca QA', '9,90', '3', 'Parafarmacia', 'REF-1'],
      ['', otherEan, 'Producto desconocido FF', '', '1', '1', '', ''],
      ['654321', '', 'PARACETAMOL repetido', '', '', '', '', ''],
      ['400011', '4006381333931', 'Codigo contradictorio', '', '', '', '', ''],
      ['', '', '', '', '', '', '', ''],
      ['', `=${eanWithZero}`, 'Formula', '', '', '', '', ''],
      ['', thirdEan, 'Variante formato A', '', '', '', '', ''],
      ['777777', '', 'Variante formato A', '', '', '', '', ''],
      ['', '', 'CREMA EJEMPLO SINTETICA', '', '8', '2', '', 'SKU-1'],
      ['12AB', '', 'Codigo malo', '', '', '', '', ''],
    ];
    const mapping = suggestUniversalMapping(headers);
    const { decisions, summary } = validateUniversalSheet(sheet(headers, rows), mapping, indexKnown(knownRows));
    const byRow = new Map(decisions.map((row) => [row.rowIndex, row]));
    assert.equal(byRow.get(2)?.decision, 'existing_cima');
    assert.equal(byRow.get(2)?.matchId, CIMA_ID);
    assert.equal(byRow.get(3)?.decision, 'existing_accessory');
    assert.equal(byRow.get(3)?.matchId, ACCESSORY_ID);
    assert.equal(byRow.get(4)?.decision, 'declared_parapharmacy');
    assert.equal(byRow.get(4)?.payload.ean, eanWithZero);
    assert.equal(byRow.get(5)?.decision, 'new');
    assert.equal(byRow.get(6)?.decision, 'duplicate');
    assert.equal(byRow.get(7)?.decision, 'conflict');
    assert.equal(byRow.get(8)?.decision, 'rejected');
    assert.equal(byRow.get(9)?.decision, 'rejected');
    assert.equal(byRow.get(10)?.decision, 'new');
    assert.equal(byRow.get(11)?.decision, 'new');
    assert.equal(byRow.get(12)?.decision, 'name_review');
    assert.equal(byRow.get(12)?.matchId, null);
    assert.equal(byRow.get(13)?.decision, 'rejected');
    const clash = validateUniversalSheet(
      sheet(headers, [['400011', '', 'ASKINA TOUCH APOSITOS 10X10 CM', '', '', '', '', '']]),
      mapping,
      indexKnown([{ id: ACCESSORY_ID, name: 'ASKINA DRESSIL ACTIVE 15X15 CM 3U', regulatoryClass: 'SNS_ACCESSORY', cn: '400011' }])
    );
    assert.equal(clash.decisions[0].decision, 'identity_conflict');
    assert.equal(clash.summary.identifierMatches, 1);
    assert.equal(clash.summary.identityConflicts, 1);
    assert.equal(clash.summary.identityValidated, 0);
    const linked = planConfirmation({
      rights: 'commercial_cleared',
      decisions: clash.decisions,
      approvedGroups: ['accesorios'],
      approvedRows: [2],
    });
    assert.equal(linked.links.length, 0);
    assert.equal(linked.creates.length, 0);
    assert.equal(summary.medicines, 1);
    assert.equal(summary.accessories, 1);
    assert.equal(summary.declaredParapharmacy, 1);
    assert.equal(masterProjection(byRow.get(4)!.payload).regulatoryClass, 'UNKNOWN');
    assert.equal('priceText' in masterProjection(byRow.get(4)!.payload), false);
    assert.equal(byRow.get(4)?.payload.terms.priceText, '9,90');
    assert.notEqual(byRow.get(10)?.payload.cn, byRow.get(11)?.payload.cn);
  });

  it('no publica ni fusiona al confirmar, y conserva el UUID en una repetición', () => {
    const headers = ['Codigo Nacional', 'EAN', 'Nombre comercial'];
    const first = validateUniversalSheet(
      sheet(headers, [['', otherEan, 'Producto desconocido FF']]),
      suggestUniversalMapping(headers),
      indexKnown(knownRows)
    );
    const blocked = planConfirmation({
      rights: 'tenant_supplied',
      decisions: first.decisions,
      approvedGroups: ['nuevas'],
    });
    assert.equal(blocked.creates.length, 0);
    assert.equal(blocked.held.length, 1);
    const cleared = planConfirmation({
      rights: 'commercial_cleared',
      decisions: first.decisions,
      approvedGroups: [],
    });
    assert.equal(cleared.creates.length, 0);
    const approved = planConfirmation({
      rights: 'commercial_cleared',
      decisions: first.decisions,
      approvedGroups: ['nuevas'],
    });
    assert.equal(approved.creates.length, 1);
    assert.equal(approved.creates[0].payload.terms.priceText, null);
    const created: KnownReference = {
      id: UNKNOWN_ID,
      name: 'Producto desconocido FF',
      regulatoryClass: 'UNKNOWN',
      ean: otherEan,
    };
    const repeated = validateUniversalSheet(
      sheet(headers, [['', otherEan, 'Producto desconocido FF']]),
      suggestUniversalMapping(headers),
      indexKnown([...knownRows, created])
    );
    assert.equal(repeated.decisions[0].decision, 'exact');
    assert.equal(repeated.decisions[0].matchId, UNKNOWN_ID);
    const cancelled = planConfirmation({
      rights: 'commercial_cleared',
      decisions: first.decisions,
      approvedGroups: ['nuevas'],
      rejectedRows: [2],
    });
    assert.equal(cancelled.creates.length, 0);
  });

  it('elige la hoja de productos y conserva el EAN como texto', async () => {
    const bytes = readFileSync(new URL('./fixtures/universal-sintetico.xlsx', import.meta.url));
    const inspected = await inspectSpreadsheetBytes({ name: 'universal-sintetico.xlsx', bytes });
    assert.equal(inspected.ok, true);
    if (!inspected.ok) return;
    assert.deepEqual(inspected.sheets.map((item) => item.name), ['Portada', 'Productos']);
    const products = inspected.sheets[1];
    assert.equal(products.rows.length, 1);
    assert.equal(products.rows[0][1], '08470001234567');
    const mapping = suggestUniversalMapping(products.headers);
    const validated = validateUniversalSheet(products, mapping, indexKnown(knownRows));
    assert.equal(validated.decisions[0].payload.ean, '08470001234567');
    assert.equal(validated.decisions[0].payload.terms.priceText, '4,50');
    assert.equal('priceText' in masterProjection(validated.decisions[0].payload), false);
  });

  it('rechaza libros con macros', () => {
    assert.equal(workbookHasMacro(Buffer.from('vbaProject'), 'catalogo.xlsx'), true);
    assert.equal(workbookHasMacro(Buffer.from('PK'), 'catalogo.xlsm'), true);
    assert.equal(workbookHasMacro(Buffer.from('PK'), 'catalogo.xlsx'), false);
  });

  it('la migración no copia precio ni stock al maestro y no publica', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/115_catalog_universal_import_v1.sql', import.meta.url),
      'utf8'
    );
    const insert = sql.slice(sql.indexOf('insert into public.ff_catalog_commercial_refs'));
    const masterInsert = insert.slice(0, insert.indexOf('insert into public.ff_catalog_identifiers'));
    assert.equal(masterInsert.includes('price_text'), false);
    assert.equal(masterInsert.includes('stock_text'), false);
    assert.equal(masterInsert.includes('photo_url'), false);
    assert.match(masterInsert, /'UNKNOWN'/);
    assert.match(masterInsert, /'internal'/);
    assert.match(masterInsert, /false/);
    assert.match(sql, /medicine_id is null/);
    assert.match(sql, /farmafacil_cima_a1/);
  });
});
