'use client';

import * as React from 'react';
import Link from 'next/link';

import { loadDocumentaryImportAction } from '@/app/(app)/catalogo/importar-ia-acciones';
import { DocImportReview } from '@/components/catalogo/master/doc-import-review';
import { Button } from '@/components/ui/button';

type Board = {
  board: Record<string, unknown> | null;
  rows: Array<Record<string, unknown>>;
  fields: Array<Record<string, unknown>>;
  images: Array<Record<string, unknown>>;
};

export function DocImportReviewPage({ importId }: { importId: string }) {
  const [board, setBoard] = React.useState<Board | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    const loaded = await loadDocumentaryImportAction(importId);
    if (!loaded.ok) {
      setError(loaded.error);
      return;
    }
    setBoard(loaded.data as Board);
  }, [importId]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-medium">Revisión del catálogo importado</h1>
          <p className="text-sm text-muted-foreground">Pantalla independiente. La aprobación no incorpora ni publica.</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/catalogo?seccion=importaciones">Volver a importaciones</Link>
        </Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {board ? (
        <DocImportReview importId={importId} board={board} onRefresh={refresh} onError={setError} />
      ) : (
        <p className="text-sm text-muted-foreground">Cargando la revisión…</p>
      )}
    </div>
  );
}
