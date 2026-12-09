'use client';

import * as React from 'react';

import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/** Fondo turquesa suave para valores sugeridos (no verificados). */
const SUGGESTED_CLASS =
  'border-teal-300/70 bg-teal-50 text-foreground placeholder:text-teal-700/40 focus-visible:ring-teal-400/40 dark:border-teal-500/40 dark:bg-teal-950/40';

export function SuggestedField({
  label,
  value,
  onChange,
  disabled,
  className,
  placeholder,
  suggested,
  sourceLabel,
  required,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  suggested?: boolean;
  sourceLabel?: string;
  required?: boolean;
  type?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <Label>
          {label}
          {required ? (
            <span className="text-destructive" aria-hidden>
              {' '}
              *
            </span>
          ) : null}
        </Label>
        {suggested && sourceLabel ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-teal-700 dark:text-teal-300">
            {sourceLabel} · editable
          </span>
        ) : null}
      </div>
      <Input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        className={cn(suggested && SUGGESTED_CLASS)}
        aria-describedby={suggested ? undefined : undefined}
      />
    </div>
  );
}

export { SUGGESTED_CLASS };
