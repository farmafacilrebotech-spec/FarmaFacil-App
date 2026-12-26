import assert from 'node:assert/strict';
import test from 'node:test';

import { detectCsvDelimiter, parseCsvText } from '../import/spreadsheet.ts';
import { extractSpreadsheetCatalog } from './doc-import/extract-spreadsheet.ts';
import { fieldValue, namesClose } from './doc-import/fields.ts';
import { extractMeasure } from './intelligence/rules.ts';
import { parsePresentationParts } from './presentation-parts.ts';
import { joinTagList, splitTagList } from './search-lexicon.ts';

const parts = (text: string) => {
  const { ambiguous, ...rest } = parsePresentationParts(text);
  assert.deepEqual(ambiguous, [], text);
  return Object.fromEntries(Object.entries(rest).filter(([, value]) => value));
};

test('separa la concentración del contenido con coma decimal', () => {
  assert.deepEqual(parts('Voltadol 11,6 mg/g gel, 60 g.'), { concentration: '11,6 mg/g', content: '60 g' });
  assert.deepEqual(parts('Voltadol Forte 23,2 mg/g gel, 100 g.'), { concentration: '23,2 mg/g', content: '100 g' });
  assert.deepEqual(parts('VOLTADOL 11,6 MG/G GEL,1 tubo de 75 g'), { concentration: '11,6 mg/g', content: '75 g', containers: '1' });
  assert.deepEqual(parts('Crema 0,5 % 30 g'), { concentration: '0,5 %', content: '30 g' });
  assert.deepEqual(parts('Ibuprofeno 40 mg/ml suspensión 200 ml'), { concentration: '40 mg/ml', content: '200 ml' });
  assert.deepEqual(parts('Solución 2,5 mg/5 ml 120 ml'), { concentration: '2,5 mg/5 ml', content: '120 ml' });
});

test('no confunde dosis con contenido', () => {
  assert.deepEqual(parts('Levotiroxina 0,088 mg 100 comprimidos'), { dose: '0,088 mg', units: '100 comprimidos' });
  assert.deepEqual(parts('Paracetamol 1 g 20 comprimidos'), { dose: '1 g', units: '20 comprimidos' });
  assert.deepEqual(parts('Vitamina D 25 µg 30 cápsulas'), { dose: '25 mcg', units: '30 cápsulas' });
});

test('distingue el contenido de cada envase del número de envases', () => {
  assert.deepEqual(parts('Ampollas de 2 ml en cajas de 10'), { content: '2 ml', containers: '10' });
  assert.deepEqual(parts('Ampollas de 2 ml en cajas de 30'), { content: '2 ml', containers: '30' });
  assert.deepEqual(parts('10 x 2 ml'), { content: '2 ml', containers: '10' });
  assert.deepEqual(parts('30 ampollas de 2 ml'), { content: '2 ml', containers: '30' });
  assert.deepEqual(parts('Colirio 30 monodosis de 0,4 ml'), { content: '0,4 ml', containers: '30' });
  assert.deepEqual(parts('Pack de 2 tubos x 75 ml'.replace('de 2 tubos', '2 tubos')), { content: '75 ml', containers: '2' });
});

test('dos contenidos distintos quedan como dato dudoso', () => {
  const result = parsePresentationParts('Crema 50 ml y 100 ml');
  assert.equal(result.content, null);
  assert.deepEqual(result.ambiguous, ['contenido']);
});

test('tonos y tamaños distintos no se unen', () => {
  assert.equal(namesClose('Base fluida Tono 01 30 ml', 'Base fluida Tono 02 30 ml'), false);
  assert.equal(namesClose('Base fluida Tono 01 30 ml', 'Base fluida Tono 01 50 ml'), false);
  assert.equal(namesClose('Voltadol 11,6 mg/g gel 60 g', 'Voltadol Forte 23,2 mg/g gel 100 g'), false);
});

test('el motor de medidas conserva los decimales', () => {
  assert.equal(extractMeasure('Colirio 0,4 ml').format, '0,4 ML');
  assert.equal(extractMeasure('Voltadol 11,6 mg/g gel, 60 g').format, '60 G');
  assert.equal(extractMeasure('Voltadol Forte 23,2 MG/G GEL,1 tubo de 100 g').format, '100 G');
  assert.equal(extractMeasure('Jarabe 1.5 L').format, '1.5 L');
  assert.equal(extractMeasure('Apósito 7,5 x 10 cm').format, '7,5X10 CM');
  assert.equal(extractMeasure('Vitamina 10 µg').format, '10 MCG');
  assert.equal(extractMeasure('Crema 50 ml y 100 ml').ambiguous, true);
});

test('las listas de términos no parten un decimal', () => {
  const terms = ['Voltadol 11,6 mg/g', 'gel antiinflamatorio'];
  assert.deepEqual(splitTagList('Voltadol 11,6 mg/g, gel antiinflamatorio; crema|pomada'), [...terms, 'crema', 'pomada']);
  assert.deepEqual(splitTagList(joinTagList(terms)), terms);
  assert.deepEqual(splitTagList('omega 3, 60 perlas'), ['omega 3', '60 perlas']);
});

test('el separador del CSV se decide fuera de las comillas', () => {
  assert.equal(detectCsvDelimiter('Nombre, marca y formato;CN;PVP'), ';');
  assert.equal(detectCsvDelimiter('"Nombre; marca",CN'), ',');
  const data = parseCsvText('Nombre, tamaño;CN\nVoltadol 11,6 mg/g gel, 60 g;700001\n');
  assert.deepEqual(data.rows, [['Voltadol 11,6 mg/g gel, 60 g', '700001']]);
});

test('una importación CSV conserva decimales y avisa si las columnas se desplazan', async () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const good = await extractSpreadsheetCatalog({
    name: 'ficticio.csv',
    bytes: bytes('Nombre;Marca;Formato;EAN\nFF-TEST gel 11,6 mg/g;Ficticia;60 g;\nFF-TEST gel 23,2 mg/g;Ficticia;100 g;\n'),
  });
  assert.deepEqual(good.presentations.map((row) => fieldValue(row.fields, 'nameOriginal')), ['FF-TEST gel 11,6 mg/g', 'FF-TEST gel 23,2 mg/g']);
  assert.deepEqual(good.presentations.map((row) => fieldValue(row.fields, 'format')), ['60 g', '100 g']);
  await assert.rejects(
    extractSpreadsheetCatalog({ name: 'ficticio.csv', bytes: bytes('Nombre,Marca,Formato\nFF-TEST gel 11,6 mg/g,Ficticia,60 g\n') }),
    /línea 2/
  );
});
