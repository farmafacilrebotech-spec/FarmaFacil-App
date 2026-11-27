'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import {
  cancelCatalogImportAction,
  finishCatalogAnalysisAction,
  purgeCatalogReviewAction,
} from '@/app/(app)/catalogo/importar-acciones';
import { Button } from '@/components/ui/button';

export function ImportCommands({
  importId,
  canFinish,
  canCancel,
  canPurge,
}: {
  importId: string;
  canFinish: boolean;
  canCancel: boolean;
  canPurge: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setMessage('');
    const response = await action();
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error ?? 'No se ha podido completar la acción.');
      return;
    }
    router.push('/catalogo?seccion=sincronizacion');
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canFinish ? (
        <Button type="button" size="sm" disabled={busy} onClick={() => run(() => finishCatalogAnalysisAction(importId))}>
          Finalizar análisis sin incorporar
        </Button>
      ) : null}
      {canCancel ? (
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => cancelCatalogImportAction(importId))}>
          Cancelar importación
        </Button>
      ) : null}
      {canPurge ? (
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => purgeCatalogReviewAction(importId))}>
          Eliminar datos de revisión
        </Button>
      ) : null}
      {message ? <p className="w-full text-sm">{message}</p> : null}
    </div>
  );
}
