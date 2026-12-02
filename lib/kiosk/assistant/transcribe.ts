import { getAssistantOpenAiConfig } from '@/lib/kiosk/assistant/config';
import { isAssistantVoiceDictationEnabled } from '@/lib/assistant/channels';
import type { AssistantChannel } from '@/lib/assistant/channels';
import { createClient } from '@/lib/supabase/server';

const MAX_AUDIO_BYTES = 2_500_000; // ~2.5 MB en memoria; no se persiste
const MAX_DURATION_SECONDS = 45;

export type TranscribeResult =
  | { ok: true; text: string; durationSeconds: number | null }
  | {
      ok: false;
      code:
        | 'feature_disabled'
        | 'config_missing'
        | 'invalid_audio'
        | 'too_long'
        | 'provider_error'
        | 'timeout'
        | 'not_authorized';
      message: string;
    };

/**
 * Transcribe audio en memoria (Whisper). No guarda el Blob ni el audio.
 * No llama al proveedor si falta clave o flag de dictado.
 * Las llamadas de pago requieren autorización + ASSISTANT_VOICE_DICTATION=on.
 */
export async function transcribeAssistantAudio(input: {
  channel: AssistantChannel;
  publicId?: string;
  audioBase64: string;
  mimeType: string;
  durationSeconds?: number;
}): Promise<TranscribeResult> {
  if (!isAssistantVoiceDictationEnabled()) {
    return {
      ok: false,
      code: 'feature_disabled',
      message:
        'El dictado por voz está desactivado hasta autorizar el consumo de transcripción en staging.',
    };
  }

  const duration =
    typeof input.durationSeconds === 'number' &&
    Number.isFinite(input.durationSeconds)
      ? input.durationSeconds
      : null;
  if (duration != null && duration > MAX_DURATION_SECONDS) {
    return {
      ok: false,
      code: 'too_long',
      message: `La grabación supera ${MAX_DURATION_SECONDS} s. Acórtala e inténtalo de nuevo.`,
    };
  }

  const b64 = String(input.audioBase64 ?? '').replace(/\s/g, '');
  if (!b64 || b64.length < 32) {
    return {
      ok: false,
      code: 'invalid_audio',
      message: 'No se ha recibido audio válido.',
    };
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(b64, 'base64');
  } catch {
    return {
      ok: false,
      code: 'invalid_audio',
      message: 'Audio no válido.',
    };
  }
  if (bytes.length === 0 || bytes.length > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      code: 'invalid_audio',
      message: 'El audio es demasiado grande o está vacío.',
    };
  }

  const config = getAssistantOpenAiConfig();
  if (!config.ok) {
    console.error(
      '[assistant/stt] config_missing: OPENAI_API_KEY ausente en el entorno'
    );
    return {
      ok: false,
      code: 'config_missing',
      message:
        'El dictado no está disponible ahora. Escribe tu mensaje o inténtalo más tarde.',
    };
  }

  const mime = (input.mimeType || 'audio/webm').split(';')[0].trim();
  const ext = mime.includes('mp4') || mime.includes('m4a') ? 'mp4' : 'webm';
  const form = new FormData();
  const blob = new Blob([bytes], { type: mime });
  form.append('file', blob, `dictation.${ext}`);
  form.append('model', 'whisper-1');
  form.append('language', 'es');
  form.append('response_format', 'json');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const res = await fetch(`${config.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error('[assistant/stt] provider', res.status);
      return {
        ok: false,
        code: 'provider_error',
        message:
          'No se ha podido transcribir. Escribe tu mensaje o inténtalo más tarde.',
      };
    }
    const json = (await res.json()) as { text?: string };
    const text = String(json.text ?? '').trim();
    if (!text) {
      return {
        ok: false,
        code: 'provider_error',
        message: 'No se ha entendido el audio. Prueba de nuevo o escribe.',
      };
    }

    // Metering opcional (mig. 119); no bloquea si falta.
    if (input.publicId && duration != null && duration > 0) {
      try {
        const supabase = createClient();
        await supabase.rpc('ff_customer_assistant_record_stt_v1', {
          p_public_id: input.publicId.trim().toLowerCase(),
          p_channel: input.channel,
          p_duration_seconds: Math.ceil(duration),
        });
      } catch {
        // ignore
      }
    }

    return { ok: true, text, durationSeconds: duration };
  } catch (err) {
    const aborted =
      err instanceof Error &&
      (err.name === 'AbortError' || /aborted/i.test(err.message));
    if (aborted) {
      return {
        ok: false,
        code: 'timeout',
        message: 'La transcripción ha tardado demasiado. Prueba de nuevo.',
      };
    }
    console.error('[assistant/stt]', err instanceof Error ? err.message : err);
    return {
      ok: false,
      code: 'provider_error',
      message: 'No se ha podido transcribir. Escribe tu mensaje.',
    };
  } finally {
    clearTimeout(timer);
    // No retener buffer
    bytes.fill(0);
  }
}
