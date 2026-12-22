'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';

import { startIsolatedSyncAction } from '@/app/(app)/catalogo/acciones';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function SyncButton({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const result = await startIsolatedSyncAction();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button type="button" disabled={disabled || pending} onClick={() => setOpen(true)}>
        Sincronizar cambios
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sincronizar con la fuente oficial</DialogTitle>
            <DialogDescription>
              Se consultarán solo los cambios recientes en la base de pruebas.
              No se repetirá la importación completa ni se activará ninguna
              programación automática.
            </DialogDescription>
          </DialogHeader>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={pending} onClick={confirm}>
              {pending ? 'Iniciando…' : 'Confirmar sincronización'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
