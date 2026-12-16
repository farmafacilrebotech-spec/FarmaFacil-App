'use client';

import type { PharmacistConsultMessage } from '@/lib/kiosk/assistant/consults/types';
import { cn } from '@/lib/utils';

function formatWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Europe/Madrid',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ConsultThreadMessages({
  messages,
  perspective,
}: {
  messages: PharmacistConsultMessage[];
  /** Quién mira el hilo: alinea burbujas. */
  perspective: 'customer' | 'pharmacy';
}) {
  if (messages.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Todavía no hay mensajes en esta conversación.
      </p>
    );
  }

  return (
    <ul className="space-y-2" aria-live="polite">
      {messages.map((m) => {
        const mine =
          perspective === 'customer'
            ? m.authorRole === 'customer'
            : m.authorRole === 'pharmacist';
        return (
          <li
            key={m.id}
            className={cn('flex', mine ? 'justify-end' : 'justify-start')}
          >
            <div
              className={cn(
                'max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm',
                mine
                  ? 'bg-[#1ABBB3]/15 text-[#0B0B0B]'
                  : 'bg-muted/70 text-foreground'
              )}
            >
              <p className="text-[11px] font-medium text-muted-foreground">
                {m.authorName} · {formatWhen(m.createdAt)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap break-words">{m.body}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
