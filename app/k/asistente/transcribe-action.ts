'use server';

import { isKioskAssistantVoiceDictationEnabled } from '@/lib/assistant/channels';
import type { DictationCaptureStats } from '@/lib/assistant/dictation-quality';
import { transcribeAssistantAudio } from '@/lib/kiosk/assistant/transcribe';
import { requireValidKioskDeviceSession } from '@/lib/kiosk/device-session';

export async function transcribeKioskAssistantAudioAction(input: {
  audioBase64: string;
  mimeType: string;
  durationSeconds?: number;
  captureStats?: DictationCaptureStats | null;
}) {
  if (!isKioskAssistantVoiceDictationEnabled()) {
    return {
      ok: false as const,
      code: 'feature_disabled' as const,
      message:
        'El dictado por voz no está activado en este entorno. Puedes escribir tu mensaje.',
    };
  }
  const session = await requireValidKioskDeviceSession();
  if (!session.ok) {
    return {
      ok: false as const,
      code: 'not_authorized' as const,
      message: 'Sesión de kiosko no válida.',
    };
  }
  return transcribeAssistantAudio({
    channel: 'kiosk',
    audioBase64: input.audioBase64,
    mimeType: input.mimeType,
    durationSeconds: input.durationSeconds,
    captureStats: input.captureStats,
  });
}
