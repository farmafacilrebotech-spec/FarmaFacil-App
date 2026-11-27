import assert from 'node:assert/strict';
import test from 'node:test';

import { buildXlsx } from './xlsx-sheet.ts';

test('el informe xlsx conserva el texto y los ceros a la izquierda', () => {
  const book = buildXlsx([
    ['Código original', 'CN candidato'],
    ['019048', '019048'],
  ]);
  assert.equal(book.readUInt32LE(0), 0x04034b50);
  const xml = book.toString('utf8');
  assert.match(xml, /019048/);
  assert.match(xml, /Código original/);
});
