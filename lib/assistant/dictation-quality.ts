/**
 * Calidad de dictado: captura, silencio y transcripciones anómalas.
 * No guarda audio ni texto de conversación.
 */

export const DICTATION_UNHEARD_MESSAGE =
  'No te he oído bien. ¿Puedes repetirlo?';

export const DICTATION_MIN_DURATION_SECONDS = 0.7;
export const DICTATION_MIN_AUDIO_BYTES = 800;
export const DICTATION_MIN_PEAK = 0.05;
export const DICTATION_MIN_RMS = 0.012;
export const DICTATION_MIN_VOICED_MS = 280;

export const DICTATION_WHISPER_LANGUAGE = 'es';

/** Sesga el reconocimiento hacia castellano y marcas habituales de parafarmacia. */
export const DICTATION_WHISPER_PROMPT =
  'Dictado en castellano en una farmacia española. Marcas de parafarmacia: Vichy, Avène, Avene, ISDIN, La Roche-Posay, CeraVe, Bioderma, Eucerin, Nuxe, Mustela.';

export type DictationCaptureStats = {
  durationSeconds: number;
  byteLength: number;
  peak: number;
  rms: number;
  voicedMs: number;
};

export type DictationQualityFailure = {
  ok: false;
  reason: 'empty' | 'too_short' | 'silence' | 'insufficient' | 'invalid_container';
  message: string;
};

const HALLUCINATION_PATTERNS: RegExp[] = [
  /amara\.org/i,
  /subt[ií]tulos?\s+realizados?\s+por/i,
  /gracias\s+por\s+ver(\s+el)?\s+v[ií]deo/i,
  /thanks\s+for\s+watching/i,
  /subtitles?\s+by(\s+the)?\s+community/i,
  /comunidad\s+de\s+amara/i,
  /transcri(ption|bed)\s+by/i,
  /www\./i,
  /suscr[ií]bete/i,
  /like\s+and\s+subscribe/i,
  /\[?\s*m[uú]sica\s*\]?/i,
  /♪|♫/,
];

const BRAND_REPLACEMENTS: Array<{ pattern: RegExp; value: string }> = [
  { pattern: /\b(?:vichi|bichi|vichie|vichy)\b/gi, value: 'Vichy' },
  { pattern: /\b(?:avene|avène|avenne)\b/gi, value: 'Avène' },
  { pattern: /\b(?:isdin|izdin|isdín)\b/gi, value: 'ISDIN' },
  {
    pattern: /\b(?:la\s+)?roche[\s-]*posay\b/gi,
    value: 'La Roche-Posay',
  },
];

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeDictationCaptureStats(
  input: unknown
): DictationCaptureStats | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const durationSeconds = finiteNumber(raw.durationSeconds);
  const byteLength = finiteNumber(raw.byteLength);
  const peak = finiteNumber(raw.peak);
  const rms = finiteNumber(raw.rms);
  const voicedMs = finiteNumber(raw.voicedMs);
  if (
    durationSeconds == null ||
    byteLength == null ||
    peak == null ||
    rms == null ||
    voicedMs == null
  ) {
    return null;
  }
  return { durationSeconds, byteLength, peak, rms, voicedMs };
}

export function inspectAudioContainer(bytes: Uint8Array): {
  ok: boolean;
  kind: 'webm' | 'mp4' | 'ogg' | 'wav' | 'unknown';
} {
  if (bytes.length >= 4) {
    if (
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    ) {
      return { ok: true, kind: 'webm' };
    }
    if (
      bytes[0] === 0x4f &&
      bytes[1] === 0x67 &&
      bytes[2] === 0x67 &&
      bytes[3] === 0x53
    ) {
      return { ok: true, kind: 'ogg' };
    }
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46
    ) {
      return { ok: true, kind: 'wav' };
    }
  }
  if (bytes.length >= 8) {
    const tag = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (tag === 'ftyp') return { ok: true, kind: 'mp4' };
  }
  return { ok: false, kind: 'unknown' };
}

/** El analizador de algunos WebView Android entrega ceros aunque el audio exista. */
export function isUnmeasuredDictationStats(
  stats: DictationCaptureStats | null | undefined
): boolean {
  if (!stats) return true;
  return stats.peak === 0 && stats.rms === 0 && stats.voicedMs === 0;
}

export function assessDictationCapture(input: {
  durationSeconds?: number | null;
  byteLength: number;
  bytes?: Uint8Array;
  stats?: DictationCaptureStats | null;
}): { ok: true } | DictationQualityFailure {
  const duration =
    input.stats?.durationSeconds ??
    (typeof input.durationSeconds === 'number' ? input.durationSeconds : null);

  if (input.byteLength < DICTATION_MIN_AUDIO_BYTES) {
    return {
      ok: false,
      reason: 'empty',
      message: DICTATION_UNHEARD_MESSAGE,
    };
  }

  if (input.bytes && !inspectAudioContainer(input.bytes).ok) {
    return {
      ok: false,
      reason: 'invalid_container',
      message: DICTATION_UNHEARD_MESSAGE,
    };
  }

  if (duration != null && duration < DICTATION_MIN_DURATION_SECONDS) {
    return {
      ok: false,
      reason: 'too_short',
      message: DICTATION_UNHEARD_MESSAGE,
    };
  }

  const stats =
    input.stats && !isUnmeasuredDictationStats(input.stats) ? input.stats : null;
  if (stats) {
    if (stats.peak < DICTATION_MIN_PEAK || stats.rms < DICTATION_MIN_RMS) {
      return {
        ok: false,
        reason: 'silence',
        message: DICTATION_UNHEARD_MESSAGE,
      };
    }
    if (stats.voicedMs < DICTATION_MIN_VOICED_MS) {
      return {
        ok: false,
        reason: 'insufficient',
        message: DICTATION_UNHEARD_MESSAGE,
      };
    }
  }

  return { ok: true };
}

export function isHallucinatedTranscript(text: string): boolean {
  const value = text.trim();
  if (!value) return true;
  if (/^[\s.。,;:¡!¿?\-–—]+$/.test(value)) return true;
  return HALLUCINATION_PATTERNS.some((pattern) => pattern.test(value));
}

export function normalizeParapharmacyBrands(text: string): string {
  let next = text;
  for (const item of BRAND_REPLACEMENTS) {
    next = next.replace(item.pattern, item.value);
  }
  return next.replace(/\s+/g, ' ').trim();
}

export function acceptDictationTranscript(
  text: string
): { ok: true; text: string } | { ok: false; message: string } {
  const trimmed = text.trim();
  if (!trimmed || isHallucinatedTranscript(trimmed)) {
    return { ok: false, message: DICTATION_UNHEARD_MESSAGE };
  }
  return { ok: true, text: normalizeParapharmacyBrands(trimmed) };
}
