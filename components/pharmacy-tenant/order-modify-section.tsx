'use client';

import * as React from 'react';

import { modifyPharmacyOrderLinesAction } from '@/app/f/[pharmacyId]/pedidos/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatEuro } from '@/lib/orders/labels';
import { formatOrderLinePriceLabel } from '@/lib/catalog/price-display';
import {
  buildModifyOpsFromDraft,
  type ModifyAddDraft,
} from '@/lib/orders/modify-order-lines-draft';
import {
  validateModifyOrderOps,
  type ModifyOrderLinesResult,
} from '@/lib/orders/modify-order-lines-map';
import { formatValuationRequiredMessage } from '@/lib/orders/order-line-pricing';
import type { PharmacyOrderDetail } from '@/lib/orders/types';

type Preview = Extract<ModifyOrderLinesResult, { ok: true }>;

/**
 * «Modificar pedido» (pedido sin cobrar, no public_qr). RPC 106.
 * Flujo: editar → vista previa (dry_run) → confirmar → guardar.
 * Altas de producto: ID (UUID) del producto de ESTA farmacia (sin buscador).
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
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [confirmed, setConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const addKey = React.useRef(0);

  function reset() {
    const q: Record<string, string> = {};
    for (const i of detail.items) q[i.id] = String(i.quantity);
    setQty(q);
    setRemoved({});
    setAdds([]);
    setPreview(null);
    setConfirmed(false);
    setError(null);
  }

  // Reinicia el borrador al cambiar la versión del pedido en servidor.
  React.useEffect(() => {
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.id, detail.updatedAt]);

  function touch() {
    // Cualquier edición invalida la vista previa y la confirmación.
    setPreview(null);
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

  async function run(confirm: boolean) {
    if (!built.ok || built.ops.length === 0) return;
    setBusy(true);
    setError(null);
    const result = await modifyPharmacyOrderLinesAction({
      pharmacyId,
      orderId: detail.id,
      ops: built.ops,
      confirm,
      expectedUpdatedAt: detail.updatedAt,
    });
    if (!result.ok) {
      setError(result.error);
      setPreview(null);
      setConfirmed(false);
      if (result.code === 'concurrent_modification') {
        await onChanged();
      }
      setBusy(false);
      return;
    }
    if (!confirm) {
      setPreview(result);
      setConfirmed(false);
      setBusy(false);
      return;
    }
    setOpen(false);
    await onChanged(
      `Pedido modificado: ${formatEuro(result.totalAmount, detail.currency)} (antes ${formatEuro(result.oldTotalAmount, detail.currency)}).`
    );
    setBusy(false);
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
        <p className="text-sm font-medium">Modificar pedido</p>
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
          Cerrar
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Producto</th>
              <th className="px-3 py-2 font-medium">Cantidad</th>
              <th className="px-3 py-2 font-medium">Precio</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {detail.items.map((item) => {
              const isRemoved = removed[item.id] === true;
              const returned = item.returnedQuantity ?? 0;
              return (
                <tr key={item.id} className={isRemoved ? 'opacity-50' : ''}>
                  <td className="px-3 py-2 align-top">
                    <span className={isRemoved ? 'line-through' : ''}>
                      {item.productName}
                    </span>
                    {returned > 0 ? (
                      <p className="text-[11px] text-muted-foreground">
                        {returned} ud. devuelta(s)
                      </p>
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
                <td className="px-3 py-2 align-top">
                  <Input
                    type="text"
                    placeholder="ID (UUID) del producto"
                    aria-label="ID del producto a añadir"
                    disabled={busy}
                    value={a.productId}
                    onChange={(e) => {
                      touch();
                      setAdds((prev) =>
                        prev.map((x) =>
                          x.key === a.key
                            ? { ...x, productId: e.target.value }
                            : x
                        )
                      );
                    }}
                    className="h-8 min-w-[16rem] font-mono text-xs"
                  />
                </td>
                <td className="px-3 py-2 align-top">
                  <Input
                    type="number"
                    min={1}
                    max={99}
                    step={1}
                    aria-label="Cantidad del producto a añadir"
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
                <td className="px-3 py-2 align-top text-xs text-muted-foreground">
                  Nuevo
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

      <div className="space-y-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            touch();
            addKey.current += 1;
            setAdds((prev) => [
              ...prev,
              { key: `add-${addKey.current}`, productId: '', quantity: '1' },
            ]);
          }}
        >
          Añadir producto
        </Button>
        <p className="text-xs text-muted-foreground">
          Sin buscador por ahora: pega el ID (UUID) del producto de esta
          farmacia. Si su PVP es 0, la línea queda «sin valorar».
        </p>
      </div>

      {draftError && hasChanges ? (
        <p className="text-xs text-amber-800" role="status">
          {draftError}
        </p>
      ) : null}
      {!built.ok ? (
        <p className="text-xs text-amber-800" role="status">
          {built.message}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy || !hasChanges || draftError != null}
          onClick={() => void run(false)}
        >
          Ver vista previa
        </Button>
      </div>

      {preview ? (
        <div className="space-y-2 rounded-md border border-sky-200 bg-sky-50/60 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Vista previa (no guardado)</Badge>
            <span className="tabular-nums">
              {formatEuro(preview.oldTotalAmount, detail.currency)} →{' '}
              <strong>{formatEuro(preview.totalAmount, detail.currency)}</strong>
            </span>
          </div>
          <ul className="space-y-1 text-xs">
            {preview.lines.map((l) => (
              <li key={l.itemId} className="flex justify-between gap-3">
                <span>
                  {l.quantity}× {l.productName}
                  {l.pricePending ? (
                    <span className="ml-2 text-amber-800">(sin valorar)</span>
                  ) : null}
                </span>
                <span className="tabular-nums">
                  {l.pricePending
                    ? 'Pendiente'
                    : formatEuro(l.lineTotal, detail.currency)}
                </span>
              </li>
            ))}
          </ul>
          {preview.pendingProductNames.length > 0 ? (
            <p className="text-xs text-amber-900">
              {formatValuationRequiredMessage(preview.pendingProductNames)}
            </p>
          ) : null}
          <label className="flex items-start gap-2 text-xs">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>
              Confirmo estos cambios sobre el pedido #{detail.displayNumber}.
            </span>
          </label>
          <Button
            type="button"
            size="sm"
            disabled={busy || !confirmed}
            onClick={() => void run(true)}
          >
            Guardar cambios
          </Button>
        </div>
      ) : null}

      {error ? (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
