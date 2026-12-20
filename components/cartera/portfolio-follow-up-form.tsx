'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { updatePortfolioFollowUpAction } from '@/app/(app)/cartera/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  PORTFOLIO_STAGES,
  PORTFOLIO_STAGE_LABELS,
  type PortfolioStage,
} from '@/lib/cartera/types';

export function PortfolioFollowUpForm({
  accountId,
  stage,
  notes,
  nextActionAt,
}: {
  accountId: string;
  stage: PortfolioStage;
  notes: string;
  nextActionAt: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setPending(true);
        setError(null);
        const result = await updatePortfolioFollowUpAction({
          accountId,
          stage: String(form.get('stage') ?? ''),
          notes: String(form.get('notes') ?? ''),
          nextActionAt: String(form.get('nextActionAt') ?? ''),
        });
        setPending(false);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        router.refresh();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="stage">Estado comercial</Label>
        <select
          id="stage"
          name="stage"
          defaultValue={stage}
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {PORTFOLIO_STAGES.map((value) => (
            <option key={value} value={value}>
              {PORTFOLIO_STAGE_LABELS[value]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="nextActionAt">Próxima acción</Label>
        <Input
          id="nextActionAt"
          name="nextActionAt"
          type="datetime-local"
          defaultValue={nextActionAt}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="notes">Notas</Label>
        <Textarea id="notes" name="notes" defaultValue={notes} rows={5} />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? 'Guardando…' : 'Guardar seguimiento'}
      </Button>
    </form>
  );
}
