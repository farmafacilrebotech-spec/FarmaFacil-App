import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DICTATION_UNHEARD_MESSAGE,
  DICTATION_WHISPER_LANGUAGE,
  DICTATION_WHISPER_PROMPT,
  acceptDictationTranscript,
  assessDictationCapture,
  inspectAudioContainer,
  isHallucinatedTranscript,
  normalizeParapharmacyBrands,
} from './dictation-quality.ts';

const WEBM_HEADER = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x00]);

describe('dictation quality', () => {
  it('configura el reconocimiento en castellano y nombra marcas', () => {
    assert.equal(DICTATION_WHISPER_LANGUAGE, 'es');
    assert.match(DICTATION_WHISPER_PROMPT, /castellano/i);
    assert.match(DICTATION_WHISPER_PROMPT, /Vichy/);
    assert.match(DICTATION_WHISPER_PROMPT, /Avène/);
    assert.match(DICTATION_WHISPER_PROMPT, /ISDIN/);
    assert.match(DICTATION_WHISPER_PROMPT, /La Roche-Posay/);
  });

  it('detecta el contenedor webm de Chromium/WebView', () => {
    assert.equal(inspectAudioContainer(WEBM_HEADER).kind, 'webm');
    assert.equal(inspectAudioContainer(Uint8Array.from([1, 2, 3, 4])).ok, false);
  });

  it('rechaza silencio y audio insuficiente antes de transcribir', () => {
    const silence = assessDictationCapture({
      durationSeconds: 3,
      byteLength: 2400,
      bytes: WEBM_HEADER,
      stats: {
        durationSeconds: 3,
        byteLength: 2400,
        peak: 0.004,
        rms: 0.001,
        voicedMs: 0,
      },
    });
    assert.equal(silence.ok, false);
    if (!silence.ok) {
      assert.equal(silence.reason, 'silence');
      assert.equal(silence.message, DICTATION_UNHEARD_MESSAGE);
    }

    const noise = assessDictationCapture({
      durationSeconds: 2.4,
      byteLength: 3200,
      bytes: WEBM_HEADER,
      stats: {
        durationSeconds: 2.4,
        byteLength: 3200,
        peak: 0.03,
        rms: 0.012,
        voicedMs: 80,
      },
    });
    assert.equal(noise.ok, false);
    if (!noise.ok) assert.equal(noise.reason, 'silence');

    const ambient = assessDictationCapture({
      durationSeconds: 3,
      byteLength: 9000,
      bytes: WEBM_HEADER,
      stats: {
        durationSeconds: 3,
        byteLength: 9000,
        peak: 0.039,
        rms: 0.0096,
        voicedMs: 3000,
      },
    });
    assert.equal(ambient.ok, false);
    if (!ambient.ok) assert.equal(ambient.reason, 'silence');
  });

  it('no trata como silencio un analizador a cero del WebView', () => {
    const unmeasured = assessDictationCapture({
      durationSeconds: 2.5,
      byteLength: 8000,
      bytes: WEBM_HEADER,
      stats: {
        durationSeconds: 2.5,
        byteLength: 8000,
        peak: 0,
        rms: 0,
        voicedMs: 0,
      },
    });
    assert.equal(unmeasured.ok, true);
  });

  it('acepta una captura con voz suficiente', () => {
    const speech = assessDictationCapture({
      durationSeconds: 2.8,
      byteLength: 12000,
      bytes: WEBM_HEADER,
      stats: {
        durationSeconds: 2.8,
        byteLength: 12000,
        peak: 0.077,
        rms: 0.021,
        voicedMs: 1400,
      },
    });
    assert.equal(speech.ok, true);
  });

  it('descarta la alucinación de Amara.org vista en el kiosko', () => {
    const invented =
      '¡Gracias por ver el vídeo! Subtítulos realizados por la comunidad de Amara.org';
    assert.equal(isHallucinatedTranscript(invented), true);
    const accepted = acceptDictationTranscript(invented);
    assert.equal(accepted.ok, false);
    if (!accepted.ok) assert.equal(accepted.message, DICTATION_UNHEARD_MESSAGE);
  });

  it('conserva una consulta real y normaliza marcas', () => {
    const accepted = acceptDictationTranscript(
      'Muéstrame todos los productos de vichi y la roche posay'
    );
    assert.equal(accepted.ok, true);
    if (accepted.ok) {
      assert.match(accepted.text, /Vichy/);
      assert.match(accepted.text, /La Roche-Posay/);
    }
    assert.equal(normalizeParapharmacyBrands('crema avene isdin'), 'crema Avène ISDIN');
  });
});
