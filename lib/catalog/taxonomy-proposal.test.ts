import assert from 'node:assert/strict';
import test from 'node:test';

import {
  currentTaxonomyTree,
  detectTaxonomyDuplicates,
  genericTypesAreNotTaxonomy,
  proposedTaxonomyTree,
  requestedCategoryMapping,
  searchTaxonomyTree,
} from './taxonomy-proposal.ts';
import { classifyProductSemantics } from './semantic-classify.ts';
import { reviewProductClassification } from './classification-review.ts';

test('los 100 FF-GEN no sustituyen a la taxonomía oficial', () => {
  const counts = genericTypesAreNotTaxonomy();
  assert.equal(counts.genericTypes, 100);
  assert.equal(counts.officialCategories, 26);
  assert.equal(counts.masterFamilies, 100);
});

test('la propuesta conserva las 26 categorías y añade subcategorías pendientes', () => {
  const current = currentTaxonomyTree();
  const proposed = proposedTaxonomyTree();
  assert.equal(current.length, 26);
  assert.equal(proposed.length, 26);
  assert.ok(proposed.find((item) => item.slug === 'vitaminas_complementos')?.subcategories.some((item) => item.name === 'Complementos para el cabello' && item.status === 'proposed'));
  assert.ok(current.every((category) => proposed.some((item) => item.slug === category.slug)));
});

test('los nombres pedidos se mapean sin crear categorías definitivas', () => {
  const mapping = requestedCategoryMapping();
  assert.equal(mapping.find((item) => item.requested === 'Dermocosmética')?.existing, 'Dermocosmética');
  assert.equal(mapping.find((item) => item.requested === 'Higiene bucodental')?.existing, 'Salud bucodental');
  assert.equal(mapping.find((item) => item.requested === 'Óptica')?.existing, 'Óptica y cuidado ocular');
});

test('detecta equivalencias y permite buscar el árbol', () => {
  const duplicates = detectTaxonomyDuplicates(['Óptica', 'optica', 'Ortopedia']);
  assert.ok(duplicates.some((item) => item.reason === 'Nombre equivalente'));
  assert.ok(searchTaxonomyTree('agua micelar').some((item) => item.slug === 'dermocosmetica'));
});

test('no fuerza subcategorías genéricas cuando falta una adecuada', () => {
  const capix = classifyProductSemantics({
    name: 'DERMMIA CAPIX REACTIVE HAIR 150ML',
    description: 'Loción para el cuidado del cabello con tendencia a la caída.',
  });
  assert.equal(capix.category, 'Cuidado capilar');
  assert.equal(capix.subcategory, null);
  assert.equal(capix.subcategoryProposal, 'Tratamientos del cuero cabelludo');

  const age = classifyProductSemantics({
    name: 'DERMMIA CREMA AGE CONTROL 50ML',
    description: 'Crema para el cuidado de los signos de la edad.',
  });
  assert.equal(age.subcategoryProposal, 'Cuidado antiedad');
  assert.notEqual(age.family, 'Hidratante facial de textura ligera');

  const laser = classifyProductSemantics({
    name: 'DERMMIA GEL POST LASER 50ML',
    description: 'Gel hidratante para el cuidado de la piel tras el láser.',
  });
  assert.equal(laser.category, 'Dermocosmética');
  assert.equal(laser.subcategoryProposal, 'Cuidado post-procedimiento');
});

test('la confianza se explica como heurística y una discrepancia muestra ambos motivos', () => {
  const review = reviewProductClassification({
    name: 'Agua micelar 500 ml',
    description: 'Agua micelar para limpiar ojos, labios y rostro.',
    format: '500 ml',
    aiClassification: {
      category: 'Descanso y bienestar',
      subcategory: 'cuidado-labial',
      family: null,
      categoryProposal: null,
      subcategoryProposal: null,
      familyProposal: null,
      origin: 'IA',
      confidence: 0.6,
      evidence: 'Coincidencia aislada de labios',
    },
  });
  assert.match(review.confidenceExplanation, /heurística/);
  assert.equal(review.discrepancy, true);
  assert.match(review.discrepancyReason ?? '', /Dermocosmética/);
});
