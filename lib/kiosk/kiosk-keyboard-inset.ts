/**
 * Caja visible del kiosko cuando el teclado reduce el viewport.
 * B55: el compositor y el botón de enviar deben permanecer a la vista.
 */

export type VisualViewportBox = {
  height: number;
  offsetTop: number;
};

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
  return innerHeight - visualHeight > 80;
}
