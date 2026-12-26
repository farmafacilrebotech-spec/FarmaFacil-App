import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { completeTaxonomyRows } = await import(pathToFileURL(path.join(root, 'lib/catalog/taxonomy-complete.ts')).href);
const { buildXlsx } = await import(pathToFileURL(path.join(root, 'lib/import/xlsx-sheet.ts')).href);

const header = [
  'Identificador',
  'Categoría',
  'Subcategoría',
  'Tipo de producto',
  'Definición',
  'Ejemplos',
  'Alias',
  'Estado actual o propuesto',
  'Posibles solapamientos',
];

const rows = [
  header,
  ...completeTaxonomyRows().map((row) => [
    row.id,
    row.category,
    row.subcategory,
    row.productType,
    row.definition,
    row.examples,
    row.aliases,
    row.status,
    row.overlaps,
  ]),
];

const outDir = path.join(root, 'docs/entregas/2026-12-24-fase54-taxonomia');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'taxonomia-completa-26-categorias.xlsx');
fs.writeFileSync(outFile, buildXlsx(rows));
console.log(JSON.stringify({ outFile, rows: rows.length - 1 }));
