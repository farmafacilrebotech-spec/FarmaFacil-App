/**
 * npm run test:csv-encoding  (o vía test:product-import suite)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  decodeCsvBuffer,
  nameLooksMojibake,
} from './csv-encoding.ts';

describe('csv-encoding', () => {
  it('conserva UTF-8 limpio', () => {
    const text = 'AGUA DE COLONIA Nº5;SKU;10\n';
    const buf = new TextEncoder().encode(text).buffer;
    const decoded = decodeCsvBuffer(buf);
    assert.equal(decoded.encoding, 'utf-8');
    assert.match(decoded.text, /Nº5/);
  });

  it('recupera Mac Roman Nº → UTF-8 legible', () => {
    // Mac Roman: Nº ≈ 0xBB (ordinal feminine is different; N + 0xA7 section? )
    // Classic: "Nº" in MacRoman often stored as N + 0xBC (º) or similar.
    // Simulamos bytes Latin-1/Mac de «Nº5» mal leídos: usamos windows-1252
    // bytes for "Nº5" (N=0x4E, º=0xBA in win-1252).
    const bytes = Uint8Array.from([
      0x41, 0x47, 0x55, 0x41, 0x20, 0x44, 0x45, 0x20, 0x43, 0x4f, 0x4c, 0x4f,
      0x4e, 0x49, 0x41, 0x20, 0x4e, 0xba, 0x35, // N + º (win-1252) + 5
      0x0a,
    ]);
    const decoded = decodeCsvBuffer(bytes.buffer);
    assert.notEqual(decoded.encoding, 'utf-8');
    assert.match(decoded.text, /Nº5|N°5/);
    assert.equal(decoded.text.includes('\uFFFD'), false);
  });

  it('nameLooksMojibake detecta �', () => {
    assert.equal(nameLooksMojibake('AGUA DE COLONIA  N�5 Y 7'), true);
    assert.equal(nameLooksMojibake('Crema facial'), false);
  });
});
