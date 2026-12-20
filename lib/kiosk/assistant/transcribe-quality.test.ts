import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DICTATION_UNHEARD_MESSAGE,
  acceptDictationTranscript,
  assessDictationCapture,
} from '../../assistant/dictation-quality.ts';

describe('transcribe gates before assistant quota', () => {
  it('un dictado fallido no produce texto enviable', () => {
    const capture = assessDictationCapture({
      durationSeconds: 0.2,
      byteLength: 120,
    });
    assert.equal(capture.ok, false);
    const transcript = acceptDictationTranscript(
      '¡Gracias por ver el vídeo! Subtítulos realizados por la comunidad de Amara.org'
    );
    assert.equal(transcript.ok, false);
    if (!transcript.ok) {
      assert.equal(transcript.message, DICTATION_UNHEARD_MESSAGE);
    }
  });

  it('el texto usable sigue editable y no se autoenvía', () => {
    const transcript = acceptDictationTranscript(
      'Muéstrame todos los productos de Vichy'
    );
    assert.equal(transcript.ok, true);
    if (transcript.ok) {
      assert.equal(transcript.text, 'Muéstrame todos los productos de Vichy');
    }
  });
});
