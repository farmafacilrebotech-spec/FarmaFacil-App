'use client';

import {
  Clock,
  Home,
  Info,
  MapPin,
  Package,
  Search,
  Sparkles,
  Stethoscope,
  Tag,
} from 'lucide-react';

import type { SuggestedPrompt } from '@/lib/assistant/suggested-prompts';
import { cn } from '@/lib/utils';

const ICONS = {
  search: Search,
  home: Home,
  package: Package,
  clock: Clock,
  map: MapPin,
  sparkles: Sparkles,
  tag: Tag,
  info: Info,
  stethoscope: Stethoscope,
} as const;

type Props = {
  prompts: SuggestedPrompt[];
  variant: 'kiosk' | 'mobile';
  disabled?: boolean;
  onSelect: (prompt: SuggestedPrompt) => void;
  className?: string;
};

/**
 * Preguntas sugeridas: tarjetas grandes en kiosko, chips compactos en móvil.
 */
export function SuggestedPromptsGrid({
  prompts,
  variant,
  disabled,
  onSelect,
  className,
}: Props) {
  if (!prompts.length) return null;

  if (variant === 'mobile') {
    return (
      <ul
        className={cn(
          'flex flex-wrap gap-1.5',
          className
        )}
        aria-label="Preguntas sugeridas"
      >
        {prompts.map((p) => {
          const Icon = ICONS[p.icon];
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onSelect(p)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#1ABBB3]/35 bg-white px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-800 shadow-sm disabled:opacity-50"
              >
                <Icon className="h-3 w-3 shrink-0 text-[#1ABBB3]" aria-hidden />
                <span className="whitespace-normal break-words text-left">
                  {p.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul
      className={cn(
        'grid grid-cols-1 gap-3 sm:grid-cols-2',
        className
      )}
      aria-label="Preguntas sugeridas"
    >
      {prompts.map((p) => {
        const Icon = ICONS[p.icon];
        return (
          <li key={p.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelect(p)}
              className="flex min-h-[4.5rem] w-full items-center gap-4 rounded-2xl border border-[#1ABBB3]/35 bg-white px-5 py-5 text-left shadow-sm active:scale-[0.99] disabled:opacity-60 sm:min-h-[5.25rem]"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1ABBB3]/12 text-[#0D9488]">
                <Icon className="h-6 w-6" aria-hidden />
              </span>
              <span className="text-lg font-semibold text-slate-800 sm:text-xl">
                {p.label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
