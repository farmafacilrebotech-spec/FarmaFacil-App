/**
 * Chime Web Audio para avisos operativos / cliente.
 * Requiere gesto previo (o AudioContext ya resumed) por política del navegador.
 */

let sharedCtx: AudioContext | null = null;
let unlockBound = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new Ctx();
  }
  return sharedCtx;
}

/** Llama desde un click/tap para desbloquear autoplay. */
export async function unlockNotificationAudio(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    unlockBound = ctx.state === 'running';
    return unlockBound;
  } catch {
    return false;
  }
}

/**
 * Enlaza un desbloqueo global con el primer gesto del usuario
 * (necesario para avisos fuera del hilo de consulta).
 */
export function bindGlobalNotificationAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onGesture = () => {
    void unlockNotificationAudio();
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture);
  return () => {
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
  };
}

export function isNotificationAudioUnlocked(): boolean {
  return unlockBound && sharedCtx?.state === 'running';
}

/**
 * Pitido corto (no archivo). Idempotente ante fallos de autoplay.
 * @returns true si se programó el sonido.
 */
export async function playNotificationChime(opts?: {
  /** Volumen lineal 0–1 (por defecto 0.18). */
  volume?: number;
}): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return false;

    const volume = Math.max(0.05, Math.min(0.4, opts?.volume ?? 0.18));
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    gain.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.7, now + 0.12);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.3);

    unlockBound = true;
    return true;
  } catch {
    return false;
  }
}
