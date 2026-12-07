import { cache } from 'react';

import { createClient } from '@/lib/supabase/server';
import { sha256Hex } from '@/lib/kiosk/crypto';
import {
  parseKioskSessionCookie,
  readKioskSessionCookie,
} from '@/lib/kiosk/session-cookie';
import {
  mapValidateDeviceSessionRpc,
  type KioskDeviceSessionResult,
  type KioskSessionFailureReason,
  type ValidKioskDeviceSession,
} from '@/lib/kiosk/device-session-map';

export type {
  KioskDeviceSessionResult,
  KioskSessionFailureReason,
  ValidKioskDeviceSession,
} from '@/lib/kiosk/device-session-map';

export { kioskSessionFailureRedirectPath } from '@/lib/kiosk/device-session-map';

/**
 * Valida la cookie de dispositivo en cada operación protegida del runtime kiosko.
 *
 * Deduplicada por request (React.cache) según `touchLastSeen`.
 * Por defecto NO toca last_seen (lecturas de catálogo/carrito/asistente).
 * Pasar `true` solo en bienvenida / heartbeat.
 *
 * Importante (Next.js RSC): **no** elimina ni modifica cookies aquí.
 */
export const requireValidKioskDeviceSession = cache(
  async (touchLastSeen = false): Promise<KioskDeviceSessionResult> => {
    const raw = readKioskSessionCookie();
    const parsed = parseKioskSessionCookie(raw);
    if (!parsed) {
      return mapValidateDeviceSessionRpc({ cookieMissing: true });
    }

    const supabase = createClient();
    const { data, error } = await supabase.rpc(
      'ff_kiosk_validate_device_session_v1',
      {
        p_credential_hash: sha256Hex(parsed.credential),
        p_touch_last_seen: touchLastSeen === true,
      }
    );

    if (error) {
      console.error('[kiosk] validate session', error.message);
      return mapValidateDeviceSessionRpc({ rpcError: true });
    }

    return mapValidateDeviceSessionRpc({ data });
  }
);
