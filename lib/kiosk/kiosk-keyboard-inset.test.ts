import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  keyboardLikelyOpen,
  readVisualViewportBox,
} from './kiosk-keyboard-inset.ts';

describe('kiosk keyboard inset', () => {
  it('usa el viewport visual cuando el teclado reduce la altura', () => {
    assert.deepEqual(
      readVisualViewportBox(1280, { height: 720, offsetTop: 0 }),
      { height: 720, offsetTop: 0 }
    );
  });

  it('conserva el desplazamiento del viewport visual', () => {
    assert.deepEqual(
      readVisualViewportBox(1280, { height: 700, offsetTop: 48 }),
      { height: 700, offsetTop: 48 }
    );
  });

  it('vuelve a la altura interior si no hay viewport visual', () => {
    assert.deepEqual(readVisualViewportBox(800, null), {
      height: 800,
      offsetTop: 0,
    });
  });

  it('detecta el teclado solo si el recorte es claro', () => {
    assert.equal(keyboardLikelyOpen(1280, 720), true);
    assert.equal(keyboardLikelyOpen(1280, 1240), false);
  });
});
