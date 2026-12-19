/**
 * Actualización automática sin recargar la app (PWA / web / kiosko).
 *
 * Política:
 * - Preferir refresh al recuperar foco / visibility / pageshow (escritorio PWA).
 * - Polling solo con pestaña visible; intervalos adaptativos opcionales.
 * - Sin consultas mientras document.hidden o enabled=false (borrador / busy).
 * - Debounce de ráfagas focus+visibility.
 */

export const LIVE_REFRESH_FOCUS_DEBOUNCE_MS = 400;

/** Intervalos base por dominio (pestaña visible, actividad reciente). */
export const LIVE_REFRESH_INTERVALS = {
  customerOrders: 8_000,
  /** Activo: 12s; en idle el hook puede alargar hasta 45s. */
  customerConsults: 12_000,
  publicOrder: 8_000,
  publicQuote: 12_000,
  pharmacyConsults: 15_000,
  pharmacyOrdersFocusOnly: null as number | null,
  /** Catálogo: solo al recuperar foco (precios/disponibilidad). */
  catalogFocusOnly: null as number | null,
  customerOrderDetail: 8_000,
  opsNotifications: 15_000,
} as const;

/** Tope de backoff cuando no hay actividad del usuario. */
export const LIVE_REFRESH_IDLE_INTERVAL_MS = 45_000;

/** Tras esta inactividad se aplica el intervalo idle. */
export const LIVE_REFRESH_IDLE_AFTER_MS = 60_000;

export function shouldRunLiveRefresh(opts: {
  visibilityState: DocumentVisibilityState | string;
  enabled?: boolean;
}): boolean {
  if (opts.enabled === false) return false;
  return opts.visibilityState === 'visible';
}

/**
 * Evita doble tick cuando focus y visibilitychange disparan seguidos.
 * Devuelve true si debe ejecutarse el refresh.
 */
export function shouldAcceptLiveRefreshTick(opts: {
  nowMs: number;
  lastAcceptedMs: number;
  debounceMs?: number;
}): boolean {
  const debounce = opts.debounceMs ?? LIVE_REFRESH_FOCUS_DEBOUNCE_MS;
  return opts.nowMs - opts.lastAcceptedMs >= debounce;
}

/**
 * Intervalo efectivo: base si hay actividad reciente; idle si no.
 * `adaptive: false` → siempre base (o null).
 */
export function resolveLiveRefreshIntervalMs(opts: {
  baseIntervalMs: number | null | undefined;
  adaptive?: boolean;
  lastActivityMs: number;
  nowMs: number;
  idleAfterMs?: number;
  idleIntervalMs?: number;
}): number | null {
  const base =
    typeof opts.baseIntervalMs === 'number' && opts.baseIntervalMs > 0
      ? opts.baseIntervalMs
      : null;
  if (base == null) return null;
  if (opts.adaptive === false) return base;
  const idleAfter = opts.idleAfterMs ?? LIVE_REFRESH_IDLE_AFTER_MS;
  const idleInterval = opts.idleIntervalMs ?? LIVE_REFRESH_IDLE_INTERVAL_MS;
  if (opts.nowMs - opts.lastActivityMs >= idleAfter) {
    return Math.max(base, idleInterval);
  }
  return base;
}
