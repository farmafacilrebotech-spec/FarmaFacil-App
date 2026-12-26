// Genera el Excel de revisión de la taxonomía. Requiere python3 con openpyxl.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { COMPLETE_TAXONOMY, PERSISTED_SUBCATEGORIES, TAXONOMY_DECISIONS, TAXONOMY_NEEDS, completeTaxonomyRows } from '../lib/catalog/taxonomy-complete.ts';
import { TAXONOMY_ATTRIBUTES } from '../lib/catalog/taxonomy-proposal.ts';
import { matchSnsFamily } from '../lib/catalog/sns-family-map.ts';
import families from '../lib/catalog/fixtures/sns-families-20261226.json' with { type: 'json' };

const rows = completeTaxonomyRows();
const idOf = (name) => rows.find((row) => row.productType === name)?.id ?? '';
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../docs/entregas/2026-12-24-fase54-taxonomia/taxonomia-completa-26-categorias.xlsx');
const sheets = [
  ['Taxonomía', [
    ['Identificador', 'Categoría', 'Subcategoría', 'Tipo de producto', 'Definición', 'Ejemplos', 'Alias', 'Estado actual o propuesto', 'Posibles solapamientos', 'Dónde está hoy', 'Tu decisión'],
    ...rows.map((row) => [row.id, row.category, row.subcategory, row.productType, row.definition, row.examples, row.aliases, row.status, row.overlaps, row.currentLocation, '']),
  ]],
  ['Decisiones', [
    ['Identificadores', 'Tipos parecidos', 'Pregunta', 'Tu decisión'],
    ...TAXONOMY_DECISIONS.map((item) => [item.types.map(idOf).join(' y '), item.types.join(' / '), item.question, '']),
  ]],
  ['Categorías', [
    ['Categoría', 'Alias', 'Criterio', 'Subcategorías', 'Tipos'],
    ...COMPLETE_TAXONOMY.map((item) => [item.name, item.aliases.join('; '), item.notes, item.subcategories.length, item.subcategories.reduce((sum, sub) => sum + sub.types.length, 0)]),
  ]],
  ['Necesidades', [
    ['Necesidad', 'Definición', 'Categorías relacionadas'],
    ...TAXONOMY_NEEDS.map((item) => [item.name, item.definition, item.relatedCategories.join('; ')]),
  ]],
  ['Atributos', [['Atributo'], ...TAXONOMY_ATTRIBUTES.map((item) => [item.name])]],
  ['Ya en base de datos', [
    ['Subcategoría existente', 'Sitio en el árbol propuesto'],
    ...PERSISTED_SUBCATEGORIES.map((item) => [item.name, item.proposed]),
  ]],
  ['Familias SNS', [
    ['Familia del nomenclátor', 'Referencias', 'Identificador', 'Categoría', 'Subcategoría', 'Tipo de producto'],
    ...families.map((item) => {
      const match = matchSnsFamily(item.family);
      return match ? [item.family, item.count, match.id, match.category, match.subcategory, match.productType] : [item.family, item.count, '', 'Revisión humana', '', ''];
    }),
  ]],
];
const python = `
import json, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
data = json.load(sys.stdin)
book = Workbook(); book.remove(book.active)
for title, rows in data['sheets']:
    sheet = book.create_sheet(title)
    for row in rows: sheet.append(row)
    for cell in sheet[1]:
        cell.font = Font(bold=True); cell.fill = PatternFill('solid', fgColor='DDEBE6')
    for column in sheet.columns:
        width = max(len(str(cell.value or '')) for cell in column)
        sheet.column_dimensions[column[0].column_letter].width = min(max(width + 2, 14), 48)
        for cell in column: cell.alignment = Alignment(wrap_text=True, vertical='top')
    sheet.freeze_panes = 'A2'; sheet.auto_filter.ref = sheet.dimensions
book.save(data['out'])
`;
const result = spawnSync('python3', ['-c', python], { input: JSON.stringify({ out, sheets }), encoding: 'utf8' });
if (result.status !== 0) throw new Error(result.stderr);
const count = (status) => rows.filter((row) => row.status === status).length;
console.log(JSON.stringify({ rows: rows.length, actual: count('Actual'), move: count('Actual, con cambio de sitio propuesto'), proposed: count('Propuesto'), decisions: TAXONOMY_DECISIONS.length }));
