'use client';

import * as React from 'react';

import { modifyPharmacyOrderLinesAction } from '@/app/f/[pharmacyId]/pedidos/actions';
import { OrderProductSearch } from '@/components/pharmacy-tenant/order-product-search';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatEuro } from '@/lib/orders/labels';
import { formatOrderLinePriceLabel } from '@/lib/catalog/price-display';
import {
  buildModifyOpsFromDraft,
  previewModifyDraftAmount,
  type ModifyAddDraft,
} from '@/lib/orders/modify-order-lines-draft';
import { validateModifyOrderOps } from '@/lib/orders/modify-order-lines-map';
import type { PharmacyOrderDetail } from '@/lib/orders/types';

/**
 * «Modificar pedido» (pedido sin cobrar, no public_qr). RPC 106.
 * Importes vivos + confirmación permanentes; dry-run interno al guardar.
 * Altas: buscador del catálogo (nombre / marca / CN / EAN).
 */
export function OrderModifySection({
  pharmacyId,
  detail,
  onChanged,
}: {
  pharmacyId: string;
  detail: PharmacyOrderDetail;
  onChanged: (message?: string) => Promise<void>;
}) {
  const [open, setOpen] = React.useState(false);
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [removed, setRemoved] = React.useState<Record<string, boolean>>({});
  const [adds, setAdds] = React.useState<ModifyAddDraft[]>([]);
  const [confirmed, setConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const addKey = React.useRef(0);
  const savingRef = React.useRef(false);

  function reset() {
    const q: Record<string, string> = {};
    for (const i of detail.items) q[i.id] = String(i.quantity);
    setQty(q);
    setRemoved({});
    setAdds([]);
    setConfirmed(false);
    setError(null);
  }

  React.useEffect(() => {
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id, detail.updatedAt]);

  function touch() {
    setConfirmed(false);
    setError(null);
  }

  const built = buildModifyOpsFromDraft({
    items: detail.items,
    qtyDraft: qty,
    removed,
    adds,
  });

  const validation =
    built.ok && built.ops.length > 0
      ? validateModifyOrderOps({
          ops: built.ops,
          existing: detail.items.map((i) => ({
            id: i.id,
            productId: i.productId,
            quantity: i.quantity,
            returnedQuantity: i.returnedQuantity,
          })),
        })
      : null;

  const draftError = !built.ok
    ? built.message
    : validation && !validation.ok
      ? validation.message
      : null;
  const hasChanges = built.ok && built.ops.length > 0;
  const live = previewModifyDraftAmount({
    items: detail.items,
    qtyDraft: qty,
    removed,
    adds,
  });
  const oldAmount = detail.totalAmount;
  const delta = Math.round((live.newAmount - oldAmount) * 100) / 100;
  const canSave =
    hasChanges && draftError == null && confirmed && !busy && !savingRef.current;

  async function save() {
    if (!canSave || !built.ok || built.ops.length === 0) return;
    if (savingRef.current) return;
    savingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      // Dry-run interno (validación servidor) antes de confirmar.
      const preview = await modifyPharmacyOrderLinesAction({
        pharmacyId,
        orderId: detail.id,
        ops: built.ops,
        confirm: false,
        expectedUpdatedAt: detail.updatedAt,
      });
      if (!preview.ok) {
        setError(preview.error);
        setConfirmed(false);
        if (preview.code === 'concurrent_modification') await onChanged();
        return;
      }
      const result = await modifyPharmacyOrderLinesAction({
        pharmacyId,
        orderId: detail.id,
        ops: built.ops,
        confirm: true,
        expectedUpdatedAt: detail.updatedAt,
      });
      if (!result.ok) {
        setError(result.error);
        setConfirmed(false);
        if (result.code === 'concurrent_modification') await onChanged();
        return;
      }
      setOpen(false);
      await onChanged(
        `Pedido modificado: ${formatEuro(result.totalAmount, detail.currency)} (antes ${formatEuro(result.oldTotalAmount, detail.currency)}).`
      );
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            reset();
            setOpen(true);
          }}
        >
          Modificar pedido
        </Button>
        <p className="text-xs text-muted-foreground">
          Cambia cantidades, elimina líneas o añade productos mientras el pedido
          no esté cobrado. El número de pedido y el QR no cambian.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          Modificar pedido #{detail.displayNumber}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            reset();
          }}
        >
          Cancelar
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium">Cantidad</th>
              <th className="px-3 py-2 font-medium">Precio</th>
              <th className="px-3 py-2 font-medium">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {detail.items.map((item) => {
              const isRemoved = Boolean(removed[item.id]);
              const returned = item.returnedQuantity ?? 0;
              return (
                <tr
                  key={item.id}
                  className={isRemoved ? 'bg-red-50/50 opacity-60' : undefined}
                >
                  <td className="px-3 py-2 align-top text-sm">
                    <span className="font-medium">{item.productName}</span>
                    {returned > 0 ? (
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        Devueltas: {returned}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <Input
                      type="number"
                      min={Math.max(1, returned)}
                      max={99}
                      step={1}
                      aria-label={`Cantidad ${item.productName}`}
                      disabled={busy || isRemoved}
                      value={qty[item.id] ?? ''}
                      onChange={(e) => {
                        touch();
                        setQty((prev) => ({ ...prev, [item.id]: e.target.value }));
                      }}
                      className="h-8 w-20 text-xs"
                    />
                  </td>
                  <td className="px-3 py-2 align-top text-xs tabular-nums">
                    {formatOrderLinePriceLabel(item)}
                  </td>
                  <td className="px-3 py-2 align-top">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-xs"
                      disabled={busy || returned > 0}
                      title={
                        returned > 0
                          ? 'No se puede eliminar una línea con devoluciones'
                          : undefined
                      }
                      onClick={() => {
                        touch();
                        setRemoved((prev) => ({
                          ...prev,
                          [item.id]: !isRemoved,
                        }));
                      }}
                    >
                      {isRemoved ? 'Restaurar' : 'Quitar'}
                    </Button>
                  </td>
                </tr>
              );
            })}
            {adds.map((a) => (
              <tr key={a.key} className="bg-emerald-50/40">
                <td className="px-3 py-2 align-top text-sm">
                  <span className="font-medium">
                    {a.productName ?? 'Producto del catálogo'}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    Nuevo · catálogo
                  </span>
                </td>
                <td className="px-3 py-2 align-top">
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    step={1}
                    aria-label={`Cantidad ${a.productName ?? 'nuevo producto'}`}
                    disabled={busy}
                    value={a.quantity}
                    onChange={(e) => {
                      touch();
                      setAdds((prev) =>
                        prev.map((x) =>
                          x.key === a.key
                            ? { ...x, quantity: e.target.value }
                            : x
                        )
                      );
                    }}
                    className="h-8 w-20 text-xs"
                  />
                </td>
                <td className="px-3 py-2 align-top text-xs tabular-nums text-muted-foreground">
                  {a.priceLabel ?? '—'}
                </td>
                <td className="px-3 py-2 align-top">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 px-2 text-xs"
                    disabled={busy}
                    onClick={() => {
                      touch();
                      setAdds((prev) => prev.filter((x) => x.key !== a.key));
                    }}
                  >
                    Quitar
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <OrderProductSearch
        pharmacyId={pharmacyId}
        disabled={busy}
        onPick={(product, quantity) => {
          touch();
          addKey.current += 1;
          setAdds((prev) => [
            ...prev,
            {
              key: `add-${addKey.current}`,
              productId: product.id,
              quantity: String(quantity),
              productName: product.name,
              priceLabel: product.priceLabel,
              unitPrice: product.price,
              pricePending: product.pricePending,
            },
          ]);
        }}
      />
      <p className="text-xs text-muted-foreground">
        El stock bajo o cero no bloquea el alta. Si el PVP del catálogo es 0,
        la línea queda «sin valorar» hasta confirmar precio.
      </p>

      <div className="space-y-1 rounded-md border border-border bg-muted/20 px-3 py-2 text-sm">
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-muted-foreground">Importe anterior</span>
          <span className="tabular-nums font-medium">
            {formatEuro(oldAmount, detail.currency)}
          </span>
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <span className="text-muted-foreground">Nuevo importe</span>
          <span className="tabular-nums font-semibold">
            {formatEuro(live.newAmount, detail.currency)}
            {live.hasPending ? (
              <span className="ml-2 text-xs font-normal text-amber-800">
                (+ pendientes)
              </span>
            ) : null}
          </span>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-border/60 pt-1">
          <span className="text-muted-foreground">Diferencia</span>
          <span
            className={`tabular-nums font-medium ${
              delta > 0
                ? 'text-emerald-800'
                : delta < 0
                  ? 'text-amber-900'
                  : ''
            }`}
          >
            {delta > 0 ? '+' : ''}
            {formatEuro(delta, detail.currency)}
          </span>
        </div>
      </div>

      {draftError && hasChanges ? (
        <p className="text-xs text-amber-800" role="status">
          {draftError}
        </p>
      ) : null}

      <label className="flex items-start gap-2 text-xs">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={confirmed}
          disabled={busy || !hasChanges || draftError != null}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          Confirmo estos cambios sobre el pedido #{detail.displayNumber}. El
          número y el QR se conservan.
        </span>
      </label>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={!canSave}
          onClick={() => void save()}
        >
          {busy ? 'Guardando…' : 'Guardar cambios'}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            reset();
          }}
        >
          Cancelar
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
