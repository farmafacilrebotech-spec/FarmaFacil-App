/**
 * Canales del asistente IA (cupo mensual compartido por farmacia).
 * Alineado con mig. 046 (`kiosk` | `customer_portal`).
 */
export const ASSISTANT_CHANNELS = ['kiosk', 'customer_portal'] as const;

export type AssistantChannel = (typeof ASSISTANT_CHANNELS)[number];

export function isAssistantChannel(value: unknown): value is AssistantChannel {
  return (
    typeof value === 'string' &&
    (ASSISTANT_CHANNELS as readonly string[]).includes(value)
  );
}

/** Feature flags de entorno (off por defecto en prod). */
export function isCustomerAssistantWebEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = (env.ASSISTANT_CUSTOMER_WEB ?? '').trim().toLowerCase();
  if (raw === '1' || raw === 'true' || raw === 'on') return true;
  // Staging: habilitado salvo opt-out explícito.
  const vercelEnv = (env.VERCEL_ENV ?? env.NODE_ENV ?? '').toLowerCase();
  if (vercelEnv === 'production' && env.NEXT_PUBLIC_APP_ENV !== 'staging') {
    return false;
  }
  if (raw === '0' || raw === 'false' || raw === 'off') return false;
  return (
    env.NEXT_PUBLIC_APP_ENV === 'staging' ||
    (env.VERCEL_URL ?? '').includes('farmafacil-staging')
  );
}

export function isAssistantVoiceDictationEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = (env.ASSISTANT_VOICE_DICTATION ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'on';
}

/**
 * Dictado del kiosko. Apagado por defecto para poder recuperarlo más adelante
 * sin retirar el código. El área cliente sigue usando ASSISTANT_VOICE_DICTATION.
 */
export function isKioskAssistantVoiceDictationEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (!isAssistantVoiceDictationEnabled(env)) return false;
  const raw = (env.ASSISTANT_KIOSK_VOICE_DICTATION ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'on';
}
