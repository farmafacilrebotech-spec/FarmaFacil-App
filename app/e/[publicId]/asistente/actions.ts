'use server';

import { loadCustomerAssistantRuntimeStatus } from '@/lib/kiosk/assistant/customer-runtime';
import { sendCustomerAssistantMessage } from '@/lib/kiosk/assistant/customer-turn';
import { isCustomerAssistantWebEnabled } from '@/lib/assistant/channels';
import { transcribeAssistantAudio } from '@/lib/kiosk/assistant/transcribe';

export async function getCustomerAssistantStatusAction(publicId: string) {
  if (!isCustomerAssistantWebEnabled()) {
    return {
      ok: false as const,
      code: 'feature_disabled' as const,
      message:
        'El asistente digital no está disponible. Acércate al mostrador.',
    };
  }
  return loadCustomerAssistantRuntimeStatus(publicId);
}

export async function sendCustomerAssistantMessageAction(input: {
  publicId: string;
  message: string;
  history?: unknown;
  intent?: 'consult_pharmacist';
}) {
  return sendCustomerAssistantMessage(input);
}

export async function transcribeCustomerAssistantAudioAction(input: {
  publicId: string;
  audioBase64: string;
  mimeType: string;
  durationSeconds?: number;
}) {
  return transcribeAssistantAudio({
    channel: 'customer_portal',
    publicId: input.publicId,
    audioBase64: input.audioBase64,
    mimeType: input.mimeType,
    durationSeconds: input.durationSeconds,
  });
}
