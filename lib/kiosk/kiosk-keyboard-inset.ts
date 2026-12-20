/**
 * Caja visible del kiosko cuando el teclado reduce el viewport
 * o se superpone sin redimensionar el WebView a pantalla completa.
 * B55: el compositor y el botón de enviar deben permanecer a la vista.
 */

export type VisualViewportBox = {
  height: number;
  offsetTop: number;
};

export type KeyboardInsetSource =
  | 'none'
  | 'native'
  | 'virtual'
  | 'visual'
  | 'overlay';

export type KeyboardLayoutInput = {
  layoutHeight: number;
  visualHeight?: number | null;
  visualOffsetTop?: number | null;
  nativeInset?: number | null;
  virtualKeyboardHeight?: number | null;
  composerFocused?: boolean;
  overlayFallback?: boolean;
};

export type KeyboardLayout = {
  height: number;
  offsetTop: number;
  inset: number;
  keyboardOpen: boolean;
  source: KeyboardInsetSource;
};

const KEYBOARD_OPEN_DELTA = 80;

function finitePositive(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

export function readVisualViewportBox(
  innerHeight: number,
  viewport?: { height: number; offsetTop: number } | null
): VisualViewportBox {
  const fallbackHeight =
    Number.isFinite(innerHeight) && innerHeight > 0 ? Math.round(innerHeight) : 0;
  if (
    !viewport ||
    !Number.isFinite(viewport.height) ||
    viewport.height <= 0
  ) {
    return { height: fallbackHeight, offsetTop: 0 };
  }
  return {
    height: Math.round(viewport.height),
    offsetTop: Number.isFinite(viewport.offsetTop)
      ? Math.max(0, Math.round(viewport.offsetTop))
      : 0,
  };
}

export function keyboardLikelyOpen(
  innerHeight: number,
  visualHeight: number
): boolean {
  if (!Number.isFinite(innerHeight) || !Number.isFinite(visualHeight)) {
    return false;
  }
  return innerHeight - visualHeight > KEYBOARD_OPEN_DELTA;
}

/**
 * El WebView del kiosko va a pantalla completa inmersiva: el teclado Android
 * puede tapar la parte inferior sin cambiar innerHeight ni visualViewport.
 */
export function shouldUseOverlayKeyboardFallback(input: {
  userAgent: string;
  coarsePointer: boolean;
  maxTouchPoints: number;
}): boolean {
  if (/FarmaFacilKiosk/i.test(input.userAgent)) return true;
  return (
    /Android/i.test(input.userAgent) &&
    (input.coarsePointer || input.maxTouchPoints > 0)
  );
}

/**
 * Reserva alta para el teclado español con barra de sugerencias.
 * Deja al menos el compositor visible.
 */
export function estimateOverlayKeyboardInset(layoutHeight: number): number {
  if (!Number.isFinite(layoutHeight) || layoutHeight <= 0) return 0;
  const minVisible = 220;
  const estimated = Math.round(layoutHeight * 0.54);
  const maxInset = Math.max(0, Math.round(layoutHeight) - minVisible);
  return Math.min(maxInset, Math.max(estimated, Math.min(320, maxInset)));
}

export function measuredKeyboardInset(
  layoutHeight: number,
  visualHeight?: number | null,
  visualOffsetTop?: number | null
): number {
  const layout = finitePositive(layoutHeight);
  const visual = finitePositive(visualHeight);
  if (!layout || !visual) return 0;
  const offset = Math.max(0, Math.round(visualOffsetTop ?? 0));
  const inset = Math.round(layout - visual - offset);
  return inset > KEYBOARD_OPEN_DELTA ? inset : 0;
}

export function resolveKeyboardLayout(
  input: KeyboardLayoutInput
): KeyboardLayout {
  const layoutHeight = Math.max(0, Math.round(input.layoutHeight || 0));
  const visual = readVisualViewportBox(
    layoutHeight,
    input.visualHeight
      ? {
          height: input.visualHeight,
          offsetTop: input.visualOffsetTop ?? 0,
        }
      : null
  );
  const nativeInset = Math.round(finitePositive(input.nativeInset));
  const virtualInset = Math.round(finitePositive(input.virtualKeyboardHeight));
  const visualInset = measuredKeyboardInset(
    layoutHeight,
    visual.height,
    visual.offsetTop
  );

  let inset = 0;
  let source: KeyboardInsetSource = 'none';
  if (nativeInset > KEYBOARD_OPEN_DELTA) {
    inset = nativeInset;
    source = 'native';
  } else if (virtualInset > KEYBOARD_OPEN_DELTA) {
    inset = virtualInset;
    source = 'virtual';
  } else if (visualInset > KEYBOARD_OPEN_DELTA) {
    inset = visualInset;
    source = 'visual';
  } else if (input.composerFocused && input.overlayFallback) {
    inset = estimateOverlayKeyboardInset(layoutHeight);
    source = inset > 0 ? 'overlay' : 'none';
  }

  const height = Math.max(0, layoutHeight - inset);
  return {
    height: height || visual.height || layoutHeight,
    offsetTop: source === 'visual' ? visual.offsetTop : 0,
    inset,
    keyboardOpen: inset > KEYBOARD_OPEN_DELTA,
    source,
  };
}
