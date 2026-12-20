'use client';

import * as React from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  assessDictationCapture,
  isUnmeasuredDictationStats,
  type DictationCaptureStats,
} from '@/lib/assistant/dictation-quality';

const MAX_MS = 45_000;
const MIC_START_TIMEOUT_MS = 20_000;

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  // Android WebView / Chromium: webm/opus. Safari / iOS: mp4/aac.
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const safariLike =
    /iPhone|iPad|Macintosh/.test(ua) &&
    /Safari/.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg/.test(ua);
  const candidates = safariLike
    ? ['audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/webm']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported?.(c)) return c;
  }
  return '';
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function micErrorMessage(error: unknown): string {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: string }).name)
      : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'El micrófono está bloqueado. Activa el permiso o escribe el mensaje.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No se ha encontrado un micrófono. Escribe el mensaje.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'El micrófono está ocupado o no responde. Cierra otras apps de audio o escribe el mensaje.';
  }
  if (name === 'TimeoutError') {
    return 'El micrófono no ha respondido. Pulsa otra vez o escribe el mensaje.';
  }
  return 'No se ha podido acceder al micrófono. Revisa el permiso o escribe el mensaje.';
}

type LevelMonitor = {
  stop: () => DictationCaptureStats;
};

function startLevelMonitor(
  stream: MediaStream,
  onLevel?: (level: number) => void
): LevelMonitor | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    const context = new AudioCtx();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let peak = 0;
    let sumSq = 0;
    let samples = 0;
    let voicedMs = 0;
    let lastTick = Date.now();
    const startedAt = lastTick;
    void context.resume().catch(() => {
      // El medidor es auxiliar: la grabación sigue aunque el contexto no arranque.
    });

    const timer = window.setInterval(() => {
      try {
        analyser.getByteTimeDomainData(data);
        let localPeak = 0;
        let localSum = 0;
        for (let i = 0; i < data.length; i++) {
          const value = (data[i]! - 128) / 128;
          const abs = Math.abs(value);
          if (abs > localPeak) localPeak = abs;
          localSum += value * value;
        }
        const rms = Math.sqrt(localSum / data.length);
        if (localPeak > peak) peak = localPeak;
        sumSq += rms * rms;
        samples += 1;
        const now = Date.now();
        if (rms >= 0.012 || localPeak >= 0.05) {
          voicedMs += now - lastTick;
        }
        lastTick = now;
        onLevel?.(Math.min(1, Math.max(rms * 4, localPeak)));
      } catch {
        onLevel?.(0);
      }
    }, 50);

    return {
      stop: () => {
        window.clearInterval(timer);
        try {
          source.disconnect();
          analyser.disconnect();
        } catch {
          // ignore
        }
        void context.close().catch(() => {
          // ignore
        });
        const durationSeconds = Math.max(0, (Date.now() - startedAt) / 1000);
        const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
        return {
          durationSeconds,
          byteLength: 0,
          peak,
          rms,
          voicedMs,
        };
      },
    };
  } catch {
    return null;
  }
}

async function requestMicStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    const error = new Error('getUserMedia unavailable');
    error.name = 'NotFoundError';
    throw error;
  }
  let timeoutId = 0;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      const error = new Error('microphone start timeout');
      error.name = 'TimeoutError';
      reject(error);
    }, MIC_START_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      }),
      timeout,
    ]);
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export type VoiceDictationControlProps = {
  disabled?: boolean;
  className?: string;
  /** Tamaño del botón mic (kiosko más grande). */
  size?: 'default' | 'kiosk';
  /**
   * Recibe audio para transcribir en servidor.
   * El texto NO se envía al asistente: el padre lo pone en el textarea.
   */
  onAudioReady: (input: {
    audioBase64: string;
    mimeType: string;
    durationSeconds: number;
    captureStats: DictationCaptureStats;
  }) => Promise<{ ok: true; text: string } | { ok: false; message: string }>;
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
};

/**
 * Dictado voluntario: mic → grabar → parar/cancelar → transcripción editable.
 * Sin escucha permanente. Sin auto-envío. Sin retención de audio.
 */
export function VoiceDictationControl({
  disabled,
  className,
  size = 'default',
  onAudioReady,
  onTranscript,
  onError,
}: VoiceDictationControlProps) {
  const [phase, setPhase] = React.useState<
    'idle' | 'starting' | 'recording' | 'transcribing' | 'unsupported'
  >('idle');
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const [level, setLevel] = React.useState(0);
  const [localError, setLocalError] = React.useState<string | null>(null);
  const mediaRef = React.useRef<MediaStream | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<BlobPart[]>([]);
  const monitorRef = React.useRef<LevelMonitor | null>(null);
  const startedAtRef = React.useRef(0);
  const timerRef = React.useRef<number | null>(null);
  const maxTimerRef = React.useRef<number | null>(null);
  const startingRef = React.useRef(false);

  const reportError = React.useCallback(
    (message: string) => {
      setLocalError(message);
      onError?.(message);
    },
    [onError]
  );

  const cleanupStream = React.useCallback(() => {
    if (monitorRef.current) {
      monitorRef.current.stop();
      monitorRef.current = null;
    }
    mediaRef.current?.getTracks().forEach((t) => t.stop());
    mediaRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (maxTimerRef.current) window.clearTimeout(maxTimerRef.current);
    timerRef.current = null;
    maxTimerRef.current = null;
    setLevel(0);
  }, []);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.isSecureContext || typeof MediaRecorder === 'undefined') {
      setPhase('unsupported');
    }
    return () => cleanupStream();
  }, [cleanupStream]);

  async function finishRecording(send: boolean) {
    const recorder = recorderRef.current;
    if (!recorder) {
      cleanupStream();
      setPhase('idle');
      return;
    }
    const mimeType = recorder.mimeType || pickMimeType() || 'audio/webm';
    const durationSeconds = Math.max(
      0,
      (Date.now() - startedAtRef.current) / 1000
    );

    setPhase('transcribing');

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        resolve();
      }
    });

    const parts = chunksRef.current.slice();
    const measured = monitorRef.current?.stop() ?? null;
    monitorRef.current = null;
    cleanupStream();

    if (!send) {
      setPhase('idle');
      setElapsedMs(0);
      return;
    }
    if (parts.length === 0) {
      reportError(
        'No se ha capturado audio. Revisa el micrófono o escribe el mensaje.'
      );
      setPhase('idle');
      setElapsedMs(0);
      return;
    }

    const blob = new Blob(parts, { type: mimeType });
    const usableStats =
      measured && !isUnmeasuredDictationStats(measured) ? measured : null;
    const captureStats: DictationCaptureStats = {
      durationSeconds,
      byteLength: blob.size,
      peak: measured?.peak ?? 1,
      rms: measured?.rms ?? 1,
      voicedMs: measured?.voicedMs ?? Math.round(durationSeconds * 1000),
    };
    const quality = assessDictationCapture({
      durationSeconds,
      byteLength: blob.size,
      stats: usableStats ? captureStats : null,
    });
    if (!quality.ok) {
      reportError(quality.message);
      setPhase('idle');
      setElapsedMs(0);
      return;
    }

    try {
      const audioBase64 = await blobToBase64(blob);
      const result = await onAudioReady({
        audioBase64,
        mimeType,
        durationSeconds,
        captureStats,
      });
      if (!result.ok) {
        reportError(result.message);
        setPhase('idle');
        setElapsedMs(0);
        return;
      }
      onTranscript(result.text);
      setLocalError(null);
      setPhase('idle');
      setElapsedMs(0);
    } catch {
      reportError(
        'No se ha podido procesar el audio. Inténtalo de nuevo o escribe el mensaje.'
      );
      setPhase('idle');
      setElapsedMs(0);
    }
  }

  async function startRecording() {
    if (disabled) {
      reportError('Espera a que termine el envío anterior y vuelve a pulsar el micrófono.');
      return;
    }
    if (phase !== 'idle' || startingRef.current) {
      if (phase === 'starting') {
        reportError('Estoy preparando el micrófono. Espera un momento.');
      }
      return;
    }
    const mime = pickMimeType();
    if (!mime && typeof MediaRecorder === 'undefined') {
      setPhase('unsupported');
      reportError(
        'Este navegador no permite dictado. Usa Chrome, Safari reciente o escribe el mensaje.'
      );
      return;
    }

    startingRef.current = true;
    setLocalError(null);
    setPhase('starting');
    try {
      const stream = await requestMicStream();
      mediaRef.current = stream;
      chunksRef.current = [];
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(
          stream,
          mime ? { mimeType: mime } : undefined
        );
      } catch {
        recorder = new MediaRecorder(stream);
      }
      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onerror = () => {
        reportError(
          'La grabación se ha interrumpido. Pulsa el micrófono para repetir o escribe el mensaje.'
        );
        cleanupStream();
        setPhase('idle');
      };
      startedAtRef.current = Date.now();
      setElapsedMs(0);
      recorder.start(250);
      setPhase('recording');
      // El medidor no debe impedir la grabación en WebView Android.
      monitorRef.current = startLevelMonitor(stream, setLevel);
      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 200);
      maxTimerRef.current = window.setTimeout(() => {
        void finishRecording(true);
      }, MAX_MS);
    } catch (error) {
      cleanupStream();
      setPhase('idle');
      reportError(micErrorMessage(error));
    } finally {
      startingRef.current = false;
    }
  }

  if (phase === 'unsupported') {
    return (
      <p className={cn('text-[11px] text-slate-500', className)}>
        Dictado no disponible en este navegador. Puedes escribir el mensaje.
      </p>
    );
  }

  const seconds = Math.floor(elapsedMs / 1000);
  const isKiosk = size === 'kiosk';
  const micBtn = isKiosk
    ? 'inline-flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-slate-200 bg-white text-slate-800 shadow-sm disabled:opacity-50'
    : 'inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 disabled:opacity-50';
  const stopBtn = isKiosk
    ? 'inline-flex h-14 items-center gap-2 rounded-2xl bg-red-600 px-5 text-base font-semibold text-white'
    : 'inline-flex h-10 items-center gap-2 rounded-full bg-red-600 px-3 text-sm font-medium text-white';
  const levelWidth = `${Math.round(Math.min(1, Math.max(0.08, level)) * 100)}%`;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap items-center gap-2">
        {phase === 'recording' ? (
          <>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 font-semibold text-red-700',
                isKiosk ? 'text-base' : 'text-xs'
              )}
              aria-live="polite"
            >
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
              </span>
              Grabando… {seconds}s
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-2 text-slate-600',
                isKiosk ? 'text-sm' : 'text-xs'
              )}
              aria-live="polite"
            >
              Nivel de voz
              <span
                className={cn(
                  'inline-block overflow-hidden rounded-full bg-slate-200',
                  isKiosk ? 'h-3 w-28' : 'h-2 w-16'
                )}
              >
                <span
                  className="block h-full rounded-full bg-emerald-500 transition-[width] duration-100"
                  style={{ width: levelWidth }}
                />
              </span>
            </span>
            <button
              type="button"
              className={stopBtn}
              onClick={() => void finishRecording(true)}
            >
              <Square className={cn(isKiosk ? 'h-4 w-4' : 'h-3.5 w-3.5', 'fill-current')} />
              Detener
            </button>
            <button
              type="button"
              className={cn(
                'font-medium text-slate-600 underline',
                isKiosk ? 'text-sm' : 'text-xs'
              )}
              onClick={() => void finishRecording(false)}
            >
              Cancelar
            </button>
          </>
        ) : phase === 'starting' ? (
          <span
            className={cn(
              'inline-flex items-center gap-2 font-medium text-slate-700',
              isKiosk ? 'text-base' : 'text-xs'
            )}
            aria-live="polite"
          >
            <Loader2 className="h-4 w-4 animate-spin" />
            Preparando micrófono…
          </span>
        ) : phase === 'transcribing' ? (
          <span
            className={cn(
              'inline-flex items-center gap-2 text-slate-600',
              isKiosk ? 'text-sm' : 'text-xs'
            )}
            aria-live="polite"
          >
            <Loader2 className="h-4 w-4 animate-spin" />
            Procesando dictado… Revisa el texto antes de enviar
          </span>
        ) : (
          <button
            type="button"
            className={micBtn}
            aria-label="Dictar por voz"
            onClick={() => void startRecording()}
          >
            <Mic className={isKiosk ? 'h-7 w-7' : 'h-4 w-4'} />
          </button>
        )}
      </div>
      {localError ? (
        <p
          className={cn(
            'rounded-2xl bg-red-50 px-3 py-2 text-red-700',
            isKiosk ? 'text-base' : 'text-xs'
          )}
          role="alert"
        >
          {localError}
        </p>
      ) : null}
    </div>
  );
}
