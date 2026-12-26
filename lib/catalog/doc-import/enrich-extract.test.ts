import assert from 'node:assert/strict';
import test from 'node:test';

import { extractIngredients, extractUsage } from './enrich-fields.ts';

test('una advertencia no es modo de empleo ni ingrediente', () => {
  const text = 'Complemento capilar de la línea Maternity. Consultar con el profesional antes de usarlo durante el embarazo o la lactancia.';
  assert.equal(extractUsage(text), null);
  assert.equal(extractIngredients(text), null);
});

test('lo que sigue a «con» solo es ingrediente si describe el producto', () => {
  assert.equal(extractIngredients('Loción para el cuidado del cabello con tendencia a la caída.'), null);
  assert.equal(extractIngredients('Crema hidratante para piel con falta de luminosidad.'), null);
  assert.equal(extractIngredients('Bálsamo nutritivo. Extender sobre la piel limpia con un masaje suave.'), null);
  assert.equal(extractIngredients('Gel exfoliante. Masajear con suavidad y aclarar.'), null);
  assert.equal(extractIngredients('Concentrado. Mezclar en la mano con la base cosmética indicada.'), null);
  assert.equal(extractIngredients('Crema con retinal, bakuchiol y péptidos para el cuidado de los signos de la edad.'), 'retinal, bakuchiol y péptidos');
  assert.equal(extractIngredients('Complemento en perlas con PEA y aceite esencial de clavo.'), 'PEA y aceite esencial de clavo');
});

test('reconoce instrucciones literales de uso', () => {
  assert.equal(extractUsage('Gel exfoliante. Masajear con suavidad y aclarar.'), 'Masajear con suavidad y aclarar.');
  assert.equal(extractUsage('Loción. Distribuir sobre el cuero cabelludo.'), 'Distribuir sobre el cuero cabelludo.');
  assert.equal(extractUsage('Complemento con astrágalo. Uso oral según la etiqueta.'), 'Uso oral según la etiqueta.');
});
