import assert from 'node:assert/strict';
import test from 'node:test';

import { detectProductCrops } from './crop.ts';
import { encodePng } from './image-codec.ts';
import { classifyFromLiteralText, generateSearchSynonyms } from '../synonyms.ts';
import { resolveProductIllustration } from '../product-illustration.ts';
import { auditCatalogAiActivation } from '../ai-activation.ts';

function groupPhoto(): Uint8Array {
  const width = 240;
  const height = 120;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  paint(data, width, 20, 20, 70, 80, [20, 90, 160]);
  paint(data, width, 140, 18, 70, 84, [180, 40, 40]);
  return encodePng({ width, height, data });
}

function paint(
  data: Uint8Array,
  width: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number]
) {
  for (let row = y; row < y + h; row += 1) {
    for (let col = x; col < x + w; col += 1) {
      const i = (row * width + col) * 4;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = 255;
    }
  }
}

test('recorta productos individuales de una fotografía de grupo y conserva el original aparte', () => {
  const bytes = groupPhoto();
  const crops = detectProductCrops({
    fileName: 'grupo.png',
    mimeType: 'image/png',
    bytes,
    kind: 'commercial',
    locator: 'pág. 1',
    identifier: null,
  });
  assert.equal(crops.length >= 2, true);
  assert.equal(crops.every((crop) => crop.bytes.byteLength > 0 && crop.bytes.byteLength !== bytes.byteLength), true);
});

test('genera sinónimos de búsqueda sin inventar indicaciones', () => {
  const synonyms = generateSearchSynonyms({ name: 'Fotoprotector ISDIN Fusion Water 50 ml', brand: 'ISDIN', format: '50 ml' });
  assert.equal(synonyms.some((item) => /fotoprotector|protector solar|crema solar/i.test(item)), true);
  assert.equal(synonyms.some((item) => /cura|trata|indicad/i.test(item)), false);
  assert.equal(synonyms.some((item) => item === 'fusion' || item === '50ml'), false);
});

test('clasifica solo con texto literal del nombre', () => {
  const classified = classifyFromLiteralText('Fotoprotector solar SPF 50');
  assert.equal(classified.category, 'Protección solar');
  const unknown = classifyFromLiteralText('Referencia interna sin pistas');
  assert.equal(unknown.category, null);
});

test('la ilustración genérica evita la caja gris cuando hay formato o categoría', () => {
  const illustration = resolveProductIllustration({ name: 'Crema solar SPF50 tubo', category: 'proteccion-solar', subcategory: null });
  assert.notEqual(illustration.kind, 'placeholder');
});

test('la IA del Maestro no usa la clave del asistente de farmacia', () => {
  const audit = auditCatalogAiActivation();
  assert.equal(audit.independentFromPharmacies, true);
  assert.equal(audit.requiredVariables.includes('OPENAI_CATALOG_API_KEY'), true);
  assert.equal(audit.requiredVariables.includes('OPENAI_API_KEY'), false);
});
