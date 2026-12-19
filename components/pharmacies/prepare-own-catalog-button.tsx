'use client';

import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { setPharmacyCatalogModeAction } from '@/app/(app)/tarifas/actions';
import { Button } from '@/components/ui/button';

/**
 * Deja el catálogo en modalidad propia para poder importar productos
 * antes de activar el piloto. No inicia los 15 días ni crea suscripción.
 */
export function PrepareOwnCatalogButton({
  pharmacyId,
  catalogMode,
}: {
  pharmacyId: string;
  catalogMode: 'generic' | 'own';
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  async function prepare() {
    if (busy || catalogMode === 'own') return;
    setBusy(true);
    const result = await setPharmacyCatalogModeAction(pharmacyId, 'own');
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(
      'Catálogo personalizado preparado. No se ha activado el piloto ni se ha creado una suscripción.'
    );
    router.refresh();
  }

  if (catalogMode === 'own') {
    return (
      <p className="text-xs text-muted-foreground">
        Catálogo personalizado preparado. Puedes importar productos antes de
        activar el piloto.
      </p>
    );
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      disabled={busy}
      onClick={() => void prepare()}
    >
      {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
      Preparar catálogo personalizado
    </Button>
  );
}
