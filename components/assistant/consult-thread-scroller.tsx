'use client';

import * as React from 'react';
import { ChevronDown } from 'lucide-react';

import { ConsultThreadMessages } from '@/components/assistant/consult-thread-messages';
import type { PharmacistConsultMessage } from '@/lib/kiosk/assistant/consults/types';
import { cn } from '@/lib/utils';

const NEAR_BOTTOM_PX = 80;

/**
 * Contenedor de hilo: abre en los mensajes recientes, autoscroll al enviar/
 * recibir si el usuario está cerca del final; si lee antiguos, conserva
 * posición y muestra «Nuevos mensajes ↓».
 */
export function ConsultThreadScroller({
  messages,
  perspective,
  className,
}: {
  messages: PharmacistConsultMessage[];
  perspective: 'customer' | 'pharmacy';
  className?: string;
}) {
  const scrollerRef = React.useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = React.useRef(true);
  const prevCountRef = React.useRef(0);
  const [showJump, setShowJump] = React.useState(false);

  const scrollToBottom = React.useCallback((smooth = false) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
    stickToBottomRef.current = true;
    setShowJump(false);
  }, []);

  React.useEffect(() => {
    // Primera carga / cambio de hilo: ir al final sin animación.
    prevCountRef.current = 0;
    stickToBottomRef.current = true;
    requestAnimationFrame(() => scrollToBottom(false));
  }, [messages[0]?.id, scrollToBottom]);

  React.useEffect(() => {
    const prev = prevCountRef.current;
    const next = messages.length;
    prevCountRef.current = next;
    if (next <= prev) return;
    if (stickToBottomRef.current) {
      requestAnimationFrame(() => scrollToBottom(true));
    } else {
      setShowJump(true);
    }
  }, [messages.length, scrollToBottom]);

  function onScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distance <= NEAR_BOTTOM_PX;
    stickToBottomRef.current = near;
    if (near) setShowJump(false);
  }

  return (
    <div className={cn('relative', className)}>
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-border p-3"
      >
        <ConsultThreadMessages messages={messages} perspective={perspective} />
        <div aria-hidden className="h-px w-full" />
      </div>
      {showJump ? (
        <button
          type="button"
          onClick={() => scrollToBottom(true)}
          className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-[#0B0B0B] px-3 py-1.5 text-xs font-semibold text-white shadow-md"
        >
          Nuevos mensajes
          <ChevronDown className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
