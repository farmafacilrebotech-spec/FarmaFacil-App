'use client';

import * as React from 'react';

import { confirmKioskLinePricesAction } from '@/app/f/[pharmacyId]/pedidos/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatEuro } from '@/lib/orders/labels';
import {
  isLineAwaitingValuation,
  listLinesAwaitingValuation,
  previewKioskTotal,
  validateKioskLinePrices,
} from '@/lib/orders/order-line-pricing';
import type { PharmacyOrderDetail } from '@/lib/orders/types';

function draftsFromItems(order: PharmacyOrderDetail): Record<string, string> {
  const next: Record<string, string> = {};
  for (const item of order.items) {
    next[item.id] = isLineAwaitingValuation(item)
      ? ''
      : item.unitPrice.toFixed(2).replace('.', ',');
  }
  return next;
}

/**
 * Valoración de líneas de pedido kiosko (RPC 106).
 * Todas las líneas deben tener precio; 0 = gratis expreso. No toca public_qr.
 */
export function OrderKioskValuationSection({
  pharmacyId,
  detail,
  onChanged,
}: {
  pharmacyId: string;
  detail: PharmacyOrderDetail;
  /** Recarga el detalle/listado; `message` se muestra como éxito. */
  onChanged: (message?: string) => Promise<void>;
}) {
  const [drafts, setDrafts] = React.useState<Record<string, string>>(() =>
    draftsFromItems(detail)
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Re-sincroniza al cambiar la versión del pedido en servidor.
  React.useEffect(() => {
    setDrafts(draftsFromItems(detail));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id, detail.updatedAt]);

  const pending = listLinesAwaitingValuation(detail.items);
  const validated = validateKioskLinePrices({
    items: detail.items.map((i) => ({ id: i.id, productName: i.productName })),
    drafts,
  });
  const liveTotal = validated.ok
    ? previewKioskTotal(detail.items, validated.lines)
    : null;

  async function save() {
    if (!validated.ok) {
      setError(validated.message);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await confirmKioskLinePricesAction({
      pharmacyId,
      orderId: detail.id,
      expectedUpdatedAt: detail.updatedAt,
      lines: validated.lines,
    });
    if (!result.ok) {
      setError(result.error);
      if (result.code === 'concurrent_modification') {
        await onChanged();
      }
      setBusy(false);
      return;
    }
    await onChanged(
      result.unchanged
        ? 'Sin cambios en la valoración.'
        : `Valoración guardada: ${formatEuro(result.totalAmount, detail.currency)}.`
    );
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">Valoración de líneas (kiosko)</p>
        {pending.length > 0 ? (
          <Badge
            variant="outline"
            className="border-amber-200 bg-amber-50 text-amber-900"
          >
            {pending.length} sin valorar
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="border-emerald-200 bg-emerald-50 text-emerald-900"
          >
            Todas valoradas
          </Badge>
        )}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium">Cant.</th>
              <th className="px-3 py-2 font-medium">P. unitario</th>
              <th className="px-3 py-2 font-medium">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {detail.items.map((item) => {
              const awaiting = isLineAwaitingValuation(item);
              const unit = validated.ok
                ? validated.lines.find((l) => l.itemId === item.id)?.unitPrice
                : undefined;
              const sub =
                unit != null
                  ? Math.round(unit * item.quantity * 100) / 100
                  : null;
              return (
                <tr key={item.id}>
                  <td className="px-3 py-2 align-top">
                    <p className="font-medium text-foreground">
                      {item.productName}
                    </p>
                    {awaiting ? (
                      <Badge
                        variant="outline"
                        className="mt-1 border-amber-200 bg-amber-50 text-[10px] text-amber-900"
                      >
                        Sin valorar
                      </Badge>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 align-top tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        aria-label={`Precio unitario ${item.productName}`}
                        disabled={busy}
                        value={drafts[item.id] ?? ''}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="h-8 w-[6.5rem] text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs"
                        disabled={busy}
                        onClick={() =>
                          setDrafts((prev) => ({ ...prev, [item.id]: '0' }))
                        }
                      >
                        Gratis
                      </Button>
                    </div>
                  </td>
                  <td className="px-3 py-2 align-top text-xs font-medium tabular-nums">
                    {sub != null ? formatEuro(sub, detail.currency) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold">
          Total calculado:{' '}
          {liveTotal != null ? formatEuro(liveTotal, detail.currency) : '—'}
        </p>
        <Button
          type="button"
          size="sm"
          disabled={busy || !validated.ok}
          onClick={() => void save()}
        >
          Guardar valoración
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Indica el precio de todas las líneas. Un precio 0 se guarda como{' '}
        <strong>gratis</strong> de forma expresa (botón «Gratis»); un campo vacío
        sigue «sin valorar». No se realiza ningún cobro al guardar.
      </p>
      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
