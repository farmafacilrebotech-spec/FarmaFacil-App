'use server';

import { loadCustomerAssistantRuntimeStatus } from '@/lib/kiosk/assistant/customer-runtime';
import { sendCustomerAssistantMessage } from '@/lib/kiosk/assistant/customer-turn';
import { isCustomerAssistantWebEnabled } from '@/lib/assistant/channels';
import { customerAssistantAvailabilityMessage } from '@/lib/assistant/customer-availability';
import { transcribeAssistantAudio } from '@/lib/kiosk/assistant/transcribe';
import type { DictationCaptureStats } from '@/lib/assistant/dictation-quality';
import { getCustomerProfile } from '@/lib/customer/queries';

export async function getCustomerAssistantStatusAction(publicId: string) {
  if (!isCustomerAssistantWebEnabled()) {
    return {
      ok: false as const,
      code: 'feature_disabled' as const,
      message: customerAssistantAvailabilityMessage('feature_disabled'),
    };
  }
  const [runtime, customer] = await Promise.all([
    loadCustomerAssistantRuntimeStatus(publicId),
    getCustomerProfile(),
  ]);
  if (!runtime.ok) return runtime;
  return {
    ...runtime,
    customerAuthenticated: customer.ok === true,
  };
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
  captureStats?: DictationCaptureStats | null;
}) {
  return transcribeAssistantAudio({
    channel: 'customer_portal',
    publicId: input.publicId,
    audioBase64: input.audioBase64,
    mimeType: input.mimeType,
    durationSeconds: input.durationSeconds,
    captureStats: input.captureStats,
  });
}
