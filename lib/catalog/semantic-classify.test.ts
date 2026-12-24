import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyProductSemantics } from './semantic-classify.ts';
import { buildSearchLexicon } from './search-lexicon.ts';
import { formatSourceLocator, formatSpanishPrice, normalizePresentationFormat } from './presentation-format.ts';
import { subcategoryBelongsToCategory } from './master-taxonomy.ts';
import { mergeIncompletePayload } from './doc-import/enrich-fields.ts';

test('el agua micelar no se clasifica como cuidado labial aunque limpie labios', () => {
  const classified = classifyProductSemantics({
    name: 'AGUA MICELAR AH 500ML',
    description: 'Agua micelar para limpiar ojos, labios y rostro.',
    format: '500ML',
  });
  assert.equal(classified.category, 'Dermocosmética');
  assert.equal(classified.subcategory, 'Limpieza facial');
  assert.equal(classified.family, 'Agua micelar');
  assert.equal(subcategoryBelongsToCategory(classified.category, classified.subcategory), true);
});

test('la crema de noche no se clasifica como descanso', () => {
  const classified = classifyProductSemantics({
    name: 'Crema de noche hidratante 50 ml',
    description: 'Aplicar por la noche antes de dormir.',
  });
  assert.equal(classified.category, 'Dermocosmética');
  assert.notEqual(classified.category, 'Descanso y bienestar');
});

test('el champú anticaída pertenece a cuidado capilar', () => {
  const classified = classifyProductSemantics({
    name: 'Champú anticaída 250 ml',
    description: 'Champú para cabello con tendencia a la caída.',
  });
  assert.equal(classified.category, 'Cuidado capilar');
  assert.equal(classified.subcategory, 'Champús');
});

test('el protector solar facial pertenece a fotoprotección facial', () => {
  const classified = classifyProductSemantics({
    name: 'Protector solar facial SPF50+ 50 ml',
    description: 'Fotoprotector facial.',
  });
  assert.equal(classified.category, 'Protección solar');
  assert.equal(classified.subcategory, 'Protección facial');
});

test('la crema de manos no se clasifica como crema facial', () => {
  const classified = classifyProductSemantics({
    name: 'Crema de manos reparadora 75 ml',
    description: 'Crema para manos secas.',
  });
  assert.equal(classified.category, 'Higiene personal');
  assert.equal(classified.subcategory, 'Manos y pies');
  assert.equal(classified.family, 'Crema de manos');
});

test('un complemento oral no se clasifica por palabras aisladas de la descripción', () => {
  const hair = classifyProductSemantics({
    name: 'HAIR CONTROL 60 CAPS',
    description: 'Complemento para el cuidado del cabello.',
    format: '60 CAPS',
  });
  assert.equal(hair.category, 'Vitaminas y complementos');
  assert.equal(hair.subcategoryProposal, 'Complementos para el cabello');
  const oralSun = classifyProductSemantics({
    name: 'SKIN CELL PROTECCION 90 CAPS',
    description: 'Complemento oral de la rutina de fotoprotección.',
    format: '90 CAPS',
  });
  assert.equal(oralSun.category, 'Vitaminas y complementos');
});

test('los sinónimos del agua micelar no son tokens sueltos ni formatos repetidos', () => {
  const lexicon = buildSearchLexicon({
    name: 'DERMMIA AGUA MICELAR AH 500ML',
    brand: 'Dermmia',
    format: '500 ml',
    description: 'Agua micelar para limpiar ojos, labios y rostro.',
  });
  assert.equal(lexicon.synonyms.includes('agua de limpieza micelar'), true);
  assert.equal(lexicon.synonyms.includes('solución micelar limpiadora'), true);
  assert.equal(lexicon.searchTerms.includes('limpiar la cara'), true);
  assert.equal(lexicon.synonyms.some((item) => item === 'agua' || item === 'micelar' || item === '500ml'), false);
  assert.equal(lexicon.searchTerms.some((item) => /dermmia agua micelar ah 500ml 500ml/.test(item)), false);
});

test('normaliza presentación, precio y localizador', () => {
  assert.equal(normalizePresentationFormat('500ML'), '500 ml');
  assert.equal(formatSpanishPrice('16.50').includes('16,50'), true);
  assert.equal(formatSourceLocator('Dermmia!6'), 'Hoja Dermmia · Fila 6');
});

test('la revisión automática no pisa un dato validado por SuperAdmin', () => {
  const merged = mergeIncompletePayload(
    {
      category: 'Dermocosmética',
      fieldSources: { category: { source: 'normalized', validated: true } },
    },
    { category: 'Descanso y bienestar', fieldSources: { category: { source: 'normalized' } } }
  );
  assert.equal(merged.category, 'Dermocosmética');
});

test('la revisión automática sustituye una subcategoría convencional incorrecta', () => {
  const merged = mergeIncompletePayload(
    {
      category: 'Cuidado capilar',
      subcategory: 'champu',
      format: '500ML',
      fieldSources: {
        category: { source: 'normalized' },
        subcategory: { source: 'normalized' },
        format: { source: 'literal' },
      },
    },
    {
      category: 'Vitaminas y complementos',
      subcategory: null,
      format: '500 ml',
      fieldSources: { category: { source: 'normalized' } },
    }
  );
  assert.equal(merged.category, 'Vitaminas y complementos');
  assert.equal(merged.subcategory, null);
  assert.equal(merged.format, '500 ml');
});
