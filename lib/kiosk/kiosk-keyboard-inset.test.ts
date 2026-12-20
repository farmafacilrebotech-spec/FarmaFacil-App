import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  estimateOverlayKeyboardInset,
  keyboardLikelyOpen,
  measuredKeyboardInset,
  readVisualViewportBox,
  resolveKeyboardLayout,
  shouldUseOverlayKeyboardFallback,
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

  it('no inventa recorte si el viewport no cambia', () => {
    assert.equal(measuredKeyboardInset(1280, 1280, 0), 0);
  });

  it('reserva espacio cuando el teclado se superpone sin redimensionar', () => {
    const layout = resolveKeyboardLayout({
      layoutHeight: 1280,
      visualHeight: 1280,
      visualOffsetTop: 0,
      composerFocused: true,
      overlayFallback: true,
    });
    assert.equal(layout.source, 'overlay');
    assert.equal(layout.keyboardOpen, true);
    assert.equal(layout.height, 1280 - estimateOverlayKeyboardInset(1280));
    assert.ok(layout.height >= 220);
  });

  it('recupera la altura completa al perder el foco si no hay recorte', () => {
    const layout = resolveKeyboardLayout({
      layoutHeight: 1280,
      visualHeight: 1280,
      composerFocused: false,
      overlayFallback: true,
    });
    assert.deepEqual(layout, {
      height: 1280,
      offsetTop: 0,
      inset: 0,
      keyboardOpen: false,
      source: 'none',
    });
  });

  it('prioriza el recorte medido frente a la estimación de superposición', () => {
    const layout = resolveKeyboardLayout({
      layoutHeight: 1280,
      visualHeight: 760,
      visualOffsetTop: 0,
      composerFocused: true,
      overlayFallback: true,
    });
    assert.equal(layout.source, 'visual');
    assert.equal(layout.height, 760);
    assert.equal(layout.inset, 520);
  });

  it('usa la altura nativa del teclado cuando el APK la informa', () => {
    const layout = resolveKeyboardLayout({
      layoutHeight: 1280,
      visualHeight: 1280,
      nativeInset: 480,
      composerFocused: true,
      overlayFallback: true,
    });
    assert.equal(layout.source, 'native');
    assert.equal(layout.inset, 480);
    assert.equal(layout.height, 800);
  });

  it('activa la reserva de superposición en el WebView del kiosko', () => {
    assert.equal(
      shouldUseOverlayKeyboardFallback({
        userAgent: 'Mozilla/5.0 FarmaFacilKiosk/0.2.18',
        coarsePointer: false,
        maxTouchPoints: 0,
      }),
      true
    );
    assert.equal(
      shouldUseOverlayKeyboardFallback({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
        coarsePointer: false,
        maxTouchPoints: 0,
      }),
      false
    );
  });

  it('el recorte del teclado también fija minHeight frente a min-h de pantalla completa', () => {
    const src = readFileSync(
      new URL('../../components/kiosk/kiosk-assistant-view.tsx', import.meta.url),
      'utf8'
    );
    assert.match(src, /min-h-\[100dvh\]/);
    assert.match(src, /minHeight: keyboardLayout\.height/);
  });
});
