import assert from 'node:assert/strict';
import test from 'node:test';

import { compareIdentity } from './identity-contrast.ts';

test('un texto idéntico valida la identidad', () => {
  assert.equal(
    compareIdentity('MODERMA FLEX ABIERTA', 'MODERMA FLEX ABIERTA'),
    'validated'
  );
});

test('dos términos oficiales compartidos y la misma medida validan la identidad', () => {
  assert.equal(
    compareIdentity(
      'ACTREEN GLYS SET NELATON 25CM CH10 30UND',
      'ACTREEN GLYS SET NELATON FEMENINO CH10 30U'
    ),
    'validated'
  );
});

test('una longitud distinta es un conflicto y no una vinculación', () => {
  assert.equal(
    compareIdentity(
      'ACTREEN CATH NELATON MUJER 25CM CH12 60U',
      'ACTREEN LITE CATH NELATON 20CM CH12 60U'
    ),
    'conflict'
  );
});

test('un modelo distinto con el mismo código es un conflicto', () => {
  assert.equal(
    compareIdentity(
      'ASKINA TOUCH APOSITOS 10X10 CM.',
      'ASKINA DRESSIL ACTIVE 15X15 CM 3U'
    ),
    'conflict'
  );
});

test('un rango abreviado queda pendiente y no se da por conflicto', () => {
  assert.equal(
    compareIdentity(
      'FLEXIMA 3S ILEO CONVEX MAXI BEIG 45/15MM',
      'FLEXIMA 3S ILEO CONVEXA MAXI BEIGE REC 45/15-26MM 30+10U'
    ),
    'pending'
  );
});

test('un nombre oficial demasiado corto deja la identidad pendiente', () => {
  assert.equal(compareIdentity('ADAPTADOR PENE CORYSAN N.4 12 UND.', 'CORYSAN 12 UNID'), 'pending');
});
