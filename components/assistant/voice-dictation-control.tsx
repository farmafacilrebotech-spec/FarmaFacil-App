'use client';

import * as React from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { cn } from '@/lib/utils';

const MAX_MS = 45_000;

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  // Safari / iOS WebView: preferir mp4/aac antes que webm.
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const safariLike = /iPhone|iPad|Macintosh/.test(ua) && /Safari/.test(ua);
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
    'idle' | 'recording' | 'transcribing' | 'unsupported'
  >('idle');
  const [elapsedMs, setElapsedMs] = React.useState(0);
  const mediaRef = React.useRef<MediaStream | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const chunksRef = React.useRef<BlobPart[]>([]);
  const startedAtRef = React.useRef(0);
  const timerRef = React.useRef<number | null>(null);
  const maxTimerRef = React.useRef<number | null>(null);

  const cleanupStream = React.useCallback(() => {
    mediaRef.current?.getTracks().forEach((t) => t.stop());
    mediaRef.current = null;
    recorderRef.current = null;
    chunksRef.current = [];
    if (timerRef.current) window.clearInterval(timerRef.current);
    if (maxTimerRef.current) window.clearTimeout(maxTimerRef.current);
    timerRef.current = null;
    maxTimerRef.current = null;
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
      0.5,
      (Date.now() - startedAtRef.current) / 1000
    );

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        resolve();
      }
    });

    const parts = chunksRef.current.slice();
    cleanupStream();

    if (!send) {
      setPhase('idle');
      setElapsedMs(0);
      return;
    }
    if (parts.length === 0) {
      onError?.(
        'No se ha capturado audio (micrófono vacío o permiso incompleto). Revisa el permiso del navegador o escribe el mensaje.'
      );
      setPhase('idle');
      setElapsedMs(0);
      return;
    }

    setPhase('transcribing');
    try {
      const blob = new Blob(parts, { type: mimeType });
      const audioBase64 = await blobToBase64(blob);
      const result = await onAudioReady({
        audioBase64,
        mimeType,
        durationSeconds,
      });
      if (!result.ok) {
        onError?.(result.message);
        setPhase('idle');
        setElapsedMs(0);
        return;
      }
      onTranscript(result.text);
      setPhase('idle');
      setElapsedMs(0);
    } catch {
      onError?.('No se ha podido procesar el audio.');
      setPhase('idle');
      setElapsedMs(0);
    }
  }

  async function startRecording() {
    if (disabled || phase !== 'idle') return;
    const mime = pickMimeType();
    if (!mime && typeof MediaRecorder === 'undefined') {
      setPhase('unsupported');
      onError?.(
        'Este navegador no permite dictado. Usa Chrome, Safari reciente o escribe el mensaje.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      mediaRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(
        stream,
        mime ? { mimeType: mime } : undefined
      );
      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      startedAtRef.current = Date.now();
      setElapsedMs(0);
      setPhase('recording');
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 200);
      maxTimerRef.current = window.setTimeout(() => {
        void finishRecording(true);
      }, MAX_MS);
    } catch {
      cleanupStream();
      setPhase('idle');
      onError?.(
        'No se ha podido acceder al micrófono. Revisa el permiso o escribe el mensaje.'
      );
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

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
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
            Escuchando… {seconds}s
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
      ) : phase === 'transcribing' ? (
        <span
          className={cn(
            'inline-flex items-center gap-2 text-slate-600',
            isKiosk ? 'text-sm' : 'text-xs'
          )}
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          Transcribiendo… Revisa el texto antes de enviar
        </span>
      ) : (
        <button
          type="button"
          disabled={disabled}
          className={micBtn}
          aria-label="Dictar por voz"
          onClick={() => void startRecording()}
        >
          <Mic className={isKiosk ? 'h-7 w-7' : 'h-4 w-4'} />
        </button>
      )}
    </div>
  );
}
