import assert from 'node:assert/strict';
import test from 'node:test';

import { catalogAiGate } from './cost.ts';
import { presentationText } from './ai-enrich.ts';
import { catalogTreatmentAllowed, reuseLabel } from '../universal-import.ts';
import { detectCatalogFile } from './detect-catalog.ts';
import { enrichPresentation, extractUsage, mergeIncompletePayload } from './enrich-fields.ts';
import { inspectSpreadsheetCatalog } from './extract-spreadsheet.ts';
import { analyzeCatalogDocument } from './pipeline.ts';
import { inspectCatalogWorkbook } from './xlsx-layout.ts';

test('Dermmia excluye la hoja Notas y no usa cabecera 0 en productos', async () => {
  const xlsx = buildDermmiaWorkbook();
  const inspected = await inspectSpreadsheetCatalog({ name: 'Catalogo_Dermmia_2026.xlsx', bytes: xlsx });
  const notes = inspected.sheets.find((sheet) => sheet.name === 'Notas');
  const products = inspected.sheets.find((sheet) => sheet.name === 'Productos');
  assert.equal(notes?.kind, 'excluded');
  assert.equal(products?.kind, 'products');
  assert.equal((products?.headerRow ?? 0) > 0, true);
  const analyzed = await analyzeCatalogDocument({ name: 'Catalogo_Dermmia_ficticio.xlsx', bytes: xlsx, known: [] });
  assert.equal(analyzed.presentations.length, 2);
  assert.equal(analyzed.presentations.every((row) => !/notas/i.test(row.locator)), true);
  assert.equal(analyzed.presentations.some((row) => row.fields.some((field) => field.field === 'cn' && field.proposed)), false);
});

test('detecta proveedor, edición y hojas al seleccionar el archivo', async () => {
  const xlsx = buildDermmiaWorkbook();
  const detected = await detectCatalogFile({ name: 'FarmaFacil_Dermmia_2026.xlsx', bytes: xlsx });
  assert.equal(detected.rights, 'unreviewed');
  assert.equal(detected.imageRights, 'unreviewed');
  assert.equal(detected.edition, '2026');
  assert.equal(detected.sheets.find((sheet) => sheet.name === 'Notas')?.include, false);
  assert.equal(detected.sheets.find((sheet) => sheet.name === 'Productos')?.include, true);
  assert.equal(detected.brands.some((brand) => /dermmia/i.test(brand)), true);
});

test('extrae modo de empleo de la descripción y no inventa CN', async () => {
  const analyzed = await analyzeCatalogDocument({
    name: 'catalogo-ficticio.csv',
    bytes: Buffer.from([
      'Referencia,Nombre,Marca,Descripcion,PVPR',
      'FF-01,Crema ficticia de prueba,MarcaFicticia,Crema hidratante para el cuidado diario. Aplicar una capa fina sobre la piel limpia.,12.50',
    ].join('\n')),
    known: [],
  });
  const row = analyzed.presentations[0];
  assert.equal(row.fields.find((field) => field.field === 'usageHint')?.proposed?.toLowerCase().includes('aplicar'), true);
  assert.equal(row.fields.find((field) => field.field === 'purposeHint')?.proposed?.toLowerCase().includes('cuidado diario'), true);
  assert.equal(row.fields.some((field) => field.field === 'cn' && field.proposed), false);
  assert.equal(extractUsage('Aplicar externamente según el envase.'), 'Aplicar externamente según el envase.');
});

test('el enriquecimiento incompleto no sobrescribe información validada', () => {
  const merged = mergeIncompletePayload(
    { name: 'Nombre validado', usageHint: '', description: 'Texto original' },
    { name: 'Nombre nuevo', usageHint: 'Aplicar según envase', description: 'Texto distinto' }
  );
  assert.equal(merged.name, 'Nombre validado');
  assert.equal(merged.description, 'Texto original');
  assert.equal(merged.usageHint, 'Aplicar según envase');
});

test('los documentos reales no se envían a IA aunque los derechos estén revisados', () => {
  const blocked = catalogAiGate({
    fictitious: false,
    rightsReviewed: true,
    estimateAccepted: true,
    maxEur: 2,
    estimatedEur: 0.1,
  });
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason ?? '', /autorización expresa/);
});

test('un catálogo real autorizado puede analizarse aunque la publicación siga pendiente', () => {
  const previous = {
    OPENAI_CATALOG_API_KEY: process.env.OPENAI_CATALOG_API_KEY,
    OPENAI_CATALOG_MODEL: process.env.OPENAI_CATALOG_MODEL,
    OPENAI_CATALOG_ENABLED: process.env.OPENAI_CATALOG_ENABLED,
    OPENAI_CATALOG_MAX_BUDGET_EUR: process.env.OPENAI_CATALOG_MAX_BUDGET_EUR,
  };
  process.env.OPENAI_CATALOG_API_KEY = 'test-key';
  process.env.OPENAI_CATALOG_MODEL = 'gpt-6-luna';
  process.env.OPENAI_CATALOG_ENABLED = '1';
  process.env.OPENAI_CATALOG_MAX_BUDGET_EUR = '2';
  try {
    const allowed = catalogAiGate({
      fictitious: false,
      rightsReviewed: false,
      aiAuthorized: true,
      treatmentAllowed: true,
      estimateAccepted: true,
      maxEur: 2,
      estimatedEur: 0.1,
    });
    assert.equal(allowed.allowed, true);
    const denied = catalogAiGate({
      fictitious: false,
      aiAuthorized: true,
      treatmentAllowed: false,
      estimateAccepted: true,
      maxEur: 2,
      estimatedEur: 0.1,
    });
    assert.equal(denied.allowed, false);
    assert.match(denied.reason ?? '', /denegado/);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value == null) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('el envío a IA excluye precios de compra, descuentos, condiciones y datos personales', () => {
  const text = presentationText({
    rowIndex: 0,
    locator: 'CSV!2',
    photos: [],
    fields: [
      { field: 'nameOriginal', original: 'Crema ficticia', proposed: 'Crema ficticia', method: 'spreadsheet', origin: 'literal', confidence: 0.9, locator: 'CSV!2' },
      { field: 'recommendedPrice', original: '12.50', proposed: '12.50', method: 'spreadsheet', origin: 'literal', confidence: 0.9, locator: 'CSV!2' },
      { field: 'descriptionFull', original: 'Aplicar según envase. Contacto prueba@farmacia.test 612345678. Precio de compra 4,20. Descuento 10%. Condiciones comerciales 30 días.', proposed: 'Aplicar según envase. Contacto prueba@farmacia.test 612345678. Precio de compra 4,20. Descuento 10%. Condiciones comerciales 30 días.', method: 'spreadsheet', origin: 'literal', confidence: 0.8, locator: 'CSV!2' },
      { field: 'purchasePrice', original: '4.20', proposed: '4.20', method: 'spreadsheet', origin: 'literal', confidence: 0.9, locator: 'CSV!2' },
    ],
  });
  assert.match(text, /Crema ficticia/);
  assert.match(text, /12\.50/);
  assert.equal(text.includes('4.20'), false);
  assert.equal(/prueba@farmacia\.test/.test(text), false);
  assert.equal(/612345678/.test(text), false);
  assert.equal(/precio de compra/i.test(text), false);
  assert.equal(/descuento/i.test(text), false);
  assert.equal(/condiciones comerciales/i.test(text), false);
});

test('los desplegables de derechos conservan los estados internos', () => {
  assert.equal(reuseLabel('unreviewed'), 'Sin revisar');
  assert.equal(reuseLabel('internal_only_attribution_required'), 'Autorizado para uso interno');
  assert.equal(reuseLabel('tenant_owned'), 'Autorizado para uso interno');
  assert.equal(reuseLabel('tenant_supplied'), 'Autorizado para una farmacia concreta');
  assert.equal(reuseLabel('commercial_cleared'), 'Autorizado para todas las farmacias de FarmaFácil');
  assert.equal(reuseLabel('denied'), 'Uso denegado');
  assert.equal(catalogTreatmentAllowed('unreviewed'), true);
  assert.equal(catalogTreatmentAllowed('denied'), false);
});

test('el presupuesto acumulado bloquea una llamada que superaría el límite', () => {
  const previous = {
    OPENAI_CATALOG_API_KEY: process.env.OPENAI_CATALOG_API_KEY,
    OPENAI_CATALOG_MODEL: process.env.OPENAI_CATALOG_MODEL,
    OPENAI_CATALOG_ENABLED: process.env.OPENAI_CATALOG_ENABLED,
    OPENAI_CATALOG_MAX_BUDGET_EUR: process.env.OPENAI_CATALOG_MAX_BUDGET_EUR,
  };
  process.env.OPENAI_CATALOG_API_KEY = 'test-key';
  process.env.OPENAI_CATALOG_MODEL = 'gpt-6-luna';
  process.env.OPENAI_CATALOG_ENABLED = '1';
  process.env.OPENAI_CATALOG_MAX_BUDGET_EUR = '2';
  try {
    const blocked = catalogAiGate({
      fictitious: true,
      rightsReviewed: false,
      aiAuthorized: true,
      treatmentAllowed: true,
      estimateAccepted: true,
      maxEur: 0.1,
      estimatedEur: 0.04,
      spentEur: 0.08,
    });
    assert.equal(blocked.allowed, false);
    assert.match(blocked.reason ?? '', /límite de esta prueba|presupuesto acumulado/);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value == null) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('una hoja de notas sin columnas de producto queda excluida', () => {
  const inspected = inspectCatalogWorkbook([
    { name: 'Notas', matrix: [['Aviso interno'], ['No usar como tarifa']] },
    { name: 'Productos', matrix: [['Codigo proveedor', 'Nombre', 'PVPR'], ['FF-01', 'Crema ficticia', '12,50']] },
  ]);
  assert.equal(inspected[0].kind, 'excluded');
  assert.equal(inspected[1].kind, 'products');
});

test('enrichPresentation registra fuente determinista', () => {
  const enriched = enrichPresentation({
    rowIndex: 0,
    locator: 'CSV!2',
    photos: [],
    fields: [
      { field: 'nameOriginal', original: 'Crema ficticia', proposed: 'Crema ficticia', method: 'spreadsheet', origin: 'literal', confidence: 0.9, locator: 'CSV!2' },
      { field: 'descriptionFull', original: 'Aplicar según el envase.', proposed: 'Aplicar según el envase.', method: 'spreadsheet', origin: 'literal', confidence: 0.8, locator: 'CSV!2' },
    ],
  });
  assert.equal(enriched.fields.some((field) => field.field === 'usageHint' && field.method === 'deterministic'), true);
});

function buildDermmiaWorkbook(): Buffer {
  const notes = [
    ['Notas del catálogo Dermmia'],
    ['Condiciones internas'],
    ['No utilizar como tarifa'],
  ];
  const products = [
    ['Catálogo Dermmia 2026'],
    ['Uso interno'],
    ['Código proveedor', 'Nombre', 'Presentación', 'PVPR', 'Descripción', 'Marca'],
    ['DM-01', 'Crema Dermmia ficticia', '50 ml', '14,90', 'Crema de prueba. Aplicar según el envase.', 'Dermmia'],
    ['DM-02', 'Gel Dermmia ficticio', '100 ml', '11,50', 'Gel de prueba para higiene diaria.', 'Dermmia'],
  ];
  const files: Record<string, string> = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Notas" sheetId="1" r:id="rId1"/><sheet name="Productos" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`,
    'xl/worksheets/sheet1.xml': worksheetXml(notes),
    'xl/worksheets/sheet2.xml': worksheetXml(products),
  };
  return buildStoredZip(Object.entries(files).map(([name, data]) => ({ name, data: Buffer.from(data) })));
}

function worksheetXml(rows: string[][]): string {
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, colIndex) => {
      const col = String.fromCharCode(65 + colIndex);
      return `<c r="${col}${rowIndex + 1}" t="inlineStr"><is><t>${value}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function buildStoredZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, entry.data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(entry.data.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + entry.data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
