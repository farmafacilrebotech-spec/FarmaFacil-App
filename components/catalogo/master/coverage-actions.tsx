'use client';

import * as React from 'react';

import { runCoverageActionForm } from '@/app/(app)/catalogo/cobertura-acciones';
import { Button } from '@/components/ui/button';

const ACTIONS = [
  ['images', 'Buscar imágenes'],
  ['descriptions', 'Buscar descripciones'],
  ['complete', 'Completar fichas'],
  ['classify', 'Clasificar productos'],
  ['synonyms', 'Generar sinónimos'],
  ['review', 'Revisar coincidencias'],
  ['approve', 'Aprobar selección'],
] as const;

export function CoverageActions({ sampleIds }: { sampleIds: string[] }) {
  const [message, setMessage] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  async function run(action: (typeof ACTIONS)[number][0]) {
    setPending(true);
    setMessage(null);
    const result = await runCoverageActionForm(action, sampleIds);
    setPending(false);
    if ('error' in result && result.error) setMessage(result.error);
    else setMessage(`Acción completada sobre ${'processed' in result ? result.processed : 0} referencias. No se ha publicado ningún producto.`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {ACTIONS.map(([id, label]) => (
          <Button key={id} type="button" variant="outline" disabled={pending} onClick={() => run(id)}>
            {label}
          </Button>
        ))}
      </div>
      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </div>
  );
}
