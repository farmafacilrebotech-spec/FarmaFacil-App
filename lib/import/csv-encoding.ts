/**
 * Decodificación de CSV de farmacia (Mac Roman / Latin-1 / UTF-8).
 * `file.text()` asume UTF-8 y convierte bytes Mac Roman en � (U+FFFD).
 */

export type CsvEncodingLabel = 'utf-8' | 'windows-1252' | 'mac-roman';

const MAC_ROMAN_LABEL = 'macintosh' as const;

function countReplacementChars(text: string): number {
  let n = 0;
  for (const ch of text) {
    if (ch === '\uFFFD') n += 1;
  }
  return n;
}

/** Heurística de mojibake típico UTF-8 leído como Latin-1/MacRoman. */
function countMojibakeHints(text: string): number {
  const hits = text.match(/Ã.|Â.|â€.|�/g);
  return hits?.length ?? 0;
}

function scoreDecoded(text: string): number {
  // Menor es mejor.
  return countReplacementChars(text) * 50 + countMojibakeHints(text) * 10;
}

function tryDecode(buffer: ArrayBuffer, label: string): string | null {
  try {
    return new TextDecoder(label, { fatal: false }).decode(buffer);
  } catch {
    return null;
  }
}

/**
 * Elige la mejor decodificación entre UTF-8, Windows-1252 y Mac Roman.
 */
export function decodeCsvBuffer(buffer: ArrayBuffer): {
  text: string;
  encoding: CsvEncodingLabel;
} {
  const utf8 = tryDecode(buffer, 'utf-8') ?? '';
  const win = tryDecode(buffer, 'windows-1252');
  const mac = tryDecode(buffer, MAC_ROMAN_LABEL);

  const candidates: Array<{ encoding: CsvEncodingLabel; text: string }> = [
    { encoding: 'utf-8', text: utf8 },
  ];
  if (win != null) candidates.push({ encoding: 'windows-1252', text: win });
  if (mac != null) candidates.push({ encoding: 'mac-roman', text: mac });

  // Prefer UTF-8 si es limpio.
  if (scoreDecoded(utf8) === 0) {
    return { text: utf8, encoding: 'utf-8' };
  }

  let best = candidates[0]!;
  let bestScore = scoreDecoded(best.text);
  for (const c of candidates.slice(1)) {
    const s = scoreDecoded(c.text);
    if (s < bestScore) {
      best = c;
      bestScore = s;
    }
  }
  return best;
}

/** Detecta nombres ya persistidos con corrupción típica (solo diagnóstico). */
export function nameLooksMojibake(name: string | null | undefined): boolean {
  const n = (name ?? '').trim();
  if (!n) return false;
  if (n.includes('\uFFFD')) return true;
  return /Ã.|Â.|â€./.test(n);
}
