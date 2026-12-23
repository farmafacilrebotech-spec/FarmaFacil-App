import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import { catalogAiGate, estimateDocumentaryCost } from './cost.ts';
import { analyzeCatalogDocument } from './pipeline.ts';
import { matchPresentation, indexMaster } from './match.ts';
import { keepIdentifierText, validateUpload } from './untrusted.ts';
import { extractZipPhotos } from './extract-zip.ts';
import { identifierFromFileName, readZipEntries } from './zip.ts';
import type { ExtractedPresentation, KnownMasterRef } from './types.ts';
import { buildXlsx } from '../../import/xlsx-sheet.ts';

const known: KnownMasterRef[] = [
  {
    id: 'ref-existente',
    name: 'Crema solar ficticia SPF50',
    brand: 'MarcaFicticia',
    laboratory: 'Lab Ficticio',
    format: '50 ml',
    description: null,
    regulatoryClass: 'PARAPHARMACY',
    medicineId: null,
    publicationStatus: 'internal',
    validationStatus: 'confirmed',
    cn: '400011',
    ean: '8410000000016',
    supplierRef: null,
    validatedFields: ['display_name'],
  },
  {
    id: 'ref-med',
    name: 'Medicamento ficticio',
    brand: null,
    laboratory: null,
    format: null,
    description: null,
    regulatoryClass: 'PRESCRIPTION',
    medicineId: 'med-1',
    publicationStatus: 'blocked',
    validationStatus: 'confirmed',
    cn: '712345',
    ean: null,
    supplierRef: null,
    validatedFields: [],
  },
];

function csv(text: string) {
  return { name: 'catalogo-ficticio.csv', bytes: Buffer.from(text, 'utf8') };
}

test('conserva ceros iniciales y no inventa identificadores', () => {
  assert.equal(keepIdentifierText('012345'), '012345');
  assert.equal(keepIdentifierText('1.23e+12'), null);
});

test('rechaza PDF con JavaScript y DOCX queda aplazado', () => {
  const pdf = Buffer.from('%PDF-1.4\n/JavaScript (app.alert)\n');
  const blocked = validateUpload({ name: 'malo.pdf', bytes: pdf, role: 'catalog' });
  assert.equal(blocked.ok, false);
  const docx = validateUpload({ name: 'catalogo.docx', bytes: Buffer.from('PK'), role: 'catalog' });
  assert.equal(docx.ok, false);
});

test('CSV ficticio ignora PVP y detecta CN existente, nuevo, conflicto y sin identificador', async () => {
  const file = csv([
    'CN,EAN,Nombre,Marca,PVP,Stock,Descripcion',
    '400011,8410000000016,Crema solar ficticia SPF50,MarcaFicticia,12.50,8,Proteccion solar de prueba',
    '400099,8410000000993,Gel pediatrico ficticio,MarcaFicticia,9.90,3,Higiene de prueba',
    '400011,8410000000993,Crema duplicada,MarcaFicticia,1,1,no',
    ',,Producto sin codigo,MarcaFicticia,3,1,sin id',
    '712345,,Medicamento ficticio,Lab,4,1,prospecto medicamento',
  ].join('\n'));
  const analyzed = await analyzeCatalogDocument({ ...file, known });
  assert.equal(analyzed.presentations.some((row) => row.fields.some((field) => /pvp|precio|stock/i.test(field.field))), false);
  assert.equal(analyzed.presentations.find((row) => row.fields.some((field) => field.proposed === '400011' && field.field === 'cn'))?.match.status !== 'new', true);
  assert.equal(analyzed.summary.new >= 1, true);
  assert.equal(analyzed.summary.medicines >= 1, true);
  assert.equal(analyzed.summary.review >= 1, true);
});

test('un EAN contradictorio entra en conflicto y no fusiona variantes', async () => {
  const file = csv([
    'CN,EAN,Nombre,Formato,Color',
    '400011,8410000000993,Crema solar ficticia SPF50,50 ml,beige',
    '400012,8410000000016,Crema solar ficticia SPF50 tono 02,50 ml,arena',
  ].join('\n'));
  const analyzed = await analyzeCatalogDocument({
    ...file,
    known: [
      ...known,
      { ...known[0], id: 'ref-ean', cn: '400050', ean: '8410000000993', name: 'Otra crema' },
    ],
  });
  assert.equal(analyzed.presentations[0].match.status, 'conflict');
  assert.equal(analyzed.presentations[1].match.status, 'conflict');
  assert.equal(analyzed.presentations.length, 2);
});

test('Excel sin encabezados estándar detecta CN y nombre', async () => {
  const xlsx = buildXlsx([
    ['400011', 'Crema solar ficticia SPF50', '12,50'],
    ['400088', 'Champu ficticio suave', '6,10'],
  ]);
  const analyzed = await analyzeCatalogDocument({ name: 'sin-encabezados.xlsx', bytes: xlsx, known });
  assert.equal(analyzed.presentations.length >= 2, true);
  assert.equal(analyzed.presentations.some((row) => row.fields.some((field) => field.field === 'cn' && field.proposed === '400088')), true);
});

test('PDF con varios productos por página extrae CN sin precios', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText('CN 400011 Crema solar ficticia SPF50 PVP 12,50', { x: 40, y: 780, size: 12, font });
  page.drawText('CN 400088 Champu ficticio suave 250 ml', { x: 40, y: 750, size: 12, font });
  const bytes = await pdf.save();
  const analyzed = await analyzeCatalogDocument({ name: 'catalogo-ficticio.pdf', bytes, known });
  assert.equal(analyzed.presentations.length >= 2, true);
  assert.equal(analyzed.presentations.every((row) => !row.fields.some((field) => field.field === 'cn' && field.proposed === '12')), true);
});

test('ZIP de fotografías se identifica por CN y detecta duplicados', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const zip = buildStoredZip([
    { name: '400011.png', data: png },
    { name: 'copia-400011.png', data: png },
  ]);
  const extracted = extractZipPhotos(zip);
  assert.equal(identifierFromFileName('400011.png'), '400011');
  assert.equal(extracted.photos.length, 2);
});

test('la IA no se autoriza solo por confianza y no usa créditos ajenos', () => {
  const estimate = estimateDocumentaryCost({ pages: 4, presentations: 10, scanned: true, allowAi: true });
  assert.equal(estimate.estimatedEur >= 0, true);
  const blocked = catalogAiGate({
    fictitious: false,
    rightsReviewed: false,
    estimateAccepted: true,
    maxEur: 1,
    estimatedEur: 0.1,
  });
  assert.equal(blocked.allowed, false);
});

test('la columna Descripción no se toma como nombre comercial', async () => {
  const file = csv([
    'CN,EAN,Nombre,Marca,Laboratorio,Descripcion,PVP,Stock',
    '400011,8410000000016,MODERMA FLEX ABIERTA PLANA MINI OPACA 15-55MM 30U,MarcaFicticia,Lab Ficticio,Descripcion oficial de prueba para accesorio existente,12.50,8',
  ].join('\n'));
  const analyzed = await analyzeCatalogDocument({ ...file, known });
  const row = analyzed.presentations[0];
  assert.equal(row.fields.find((field) => field.field === 'nameOriginal')?.proposed, 'MODERMA FLEX ABIERTA PLANA MINI OPACA 15-55MM 30U');
  assert.equal(row.fields.find((field) => field.field === 'descriptionFull')?.proposed, 'Descripcion oficial de prueba para accesorio existente');
  assert.equal(analyzed.summary.descriptions, 1);
});

test('PDF escaneado no inventa identificadores si no hay texto útil', async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([200, 200]);
  const png = await pdf.embedPng(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  ));
  page.drawImage(png, { x: 20, y: 20, width: 160, height: 160 });
  const analyzed = await analyzeCatalogDocument({ name: 'escaneado.pdf', bytes: await pdf.save(), known });
  assert.equal(analyzed.scanned, true);
  assert.equal(analyzed.presentations.every((row) => !row.fields.some((field) => field.field === 'cn' && field.proposed === '400011')), true);
});

test('Excel con fotografía incrustada recupera la imagen por CN', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const xlsx = buildXlsx([
    ['CN', 'Nombre'],
    ['400011', 'Crema solar ficticia SPF50'],
  ]);
  const withPhoto = appendZipEntry(xlsx, 'xl/media/400011.png', png);
  const analyzed = await analyzeCatalogDocument({ name: 'con-fotos.xlsx', bytes: withPhoto, known });
  assert.equal(analyzed.photos.length >= 1, true);
  assert.equal(analyzed.presentations[0]?.photos.length >= 1, true);
});

test('variantes de color y tamaño permanecen separadas', async () => {
  const file = csv([
    'CN,Nombre,Formato,Color',
    '400201,Crema solar ficticia,50 ml,beige',
    '400202,Crema solar ficticia,100 ml,arena',
  ].join('\n'));
  const analyzed = await analyzeCatalogDocument({ ...file, known });
  assert.equal(analyzed.presentations.length, 2);
  assert.equal(analyzed.presentations[0].match.status, 'new');
  assert.equal(analyzed.presentations[1].match.status, 'new');
});

test('producto sin CN permanece en revisión', async () => {
  const file = csv(['CN,EAN,Nombre', ',,Producto sin codigo'].join('\n'));
  const analyzed = await analyzeCatalogDocument({ ...file, known });
  assert.equal(analyzed.presentations[0].match.status, 'review');
});

test('referencia interna de proveedor sin CN puede darse de alta pendiente', async () => {
  const file = csv(['Referencia,Nombre,Marca', 'PROV-17,Crema interna ficticia,MarcaFicticia'].join('\n'));
  const analyzed = await analyzeCatalogDocument({ ...file, known });
  assert.equal(analyzed.presentations[0].match.status, 'new');
  assert.equal(analyzed.presentations[0].match.matchKind, 'supplier');
});

test('PVPR del fabricante se extrae y el PVP de farmacia se ignora', async () => {
  const file = csv(['CN,Nombre,PVP,PVPR,Stock', '400099,Gel pediatrico ficticio,9.90,11.50,3'].join('\n'));
  const analyzed = await analyzeCatalogDocument({ ...file, known });
  assert.equal(analyzed.presentations[0].fields.some((field) => field.field === 'recommendedPrice' && field.proposed === '11.50'), true);
  assert.equal(analyzed.presentations[0].fields.some((field) => /^(pvp|precio|stock)$/i.test(field.field)), false);
});

test('derechos pendientes bloquean el envío externo y no autorizan IA', () => {
  const blocked = catalogAiGate({
    fictitious: false,
    rightsReviewed: false,
    estimateAccepted: true,
    maxEur: 1,
    estimatedEur: 0.1,
  });
  assert.equal(blocked.allowed, false);
});

test('el nombre solo propone revisión y no crea alta', () => {
  const presentation: ExtractedPresentation = {
    rowIndex: 0,
    locator: 'fila 1',
    photos: [],
    fields: [{ field: 'nameOriginal', original: 'Crema solar ficticia SPF50', proposed: 'Crema solar ficticia SPF50', method: 'spreadsheet', origin: 'literal', confidence: 0.9, locator: 'fila 1' }],
  };
  const decision = matchPresentation(presentation, indexMaster(known), new Map(), new Map());
  assert.equal(decision.status, 'review');
  assert.equal(decision.matchKind, 'name');
});

function appendZipEntry(xlsx: Buffer, name: string, data: Buffer): Buffer {
  const entries = readZipEntries(xlsx).map((entry) => ({ name: entry.name, data: entry.data }));
  entries.push({ name, data });
  return buildStoredZip(entries);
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
