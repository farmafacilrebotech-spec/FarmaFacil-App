'use client';

import * as React from 'react';

import { registerPharmacyOrderReturnAction } from '@/app/f/[pharmacyId]/pedidos/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatEuro } from '@/lib/orders/labels';
import {
  MAX_RETURN_REASON_LENGTH,
  returnableQuantity,
  validateReturnRequest,
} from '@/lib/orders/register-order-return-map';
import type { PharmacyOrderDetail } from '@/lib/orders/types';

function formatReturnWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * «Devolución» (pedido cobrado/entregado). RPC 106.
 * Usa el precio aplicado de la línea. No genera transferencia bancaria.
 * Incluye histórico (autor, fecha, cantidades e importes).
 */
export function OrderReturnSection({
  pharmacyId,
  detail,
  onChanged,
  onValuationRequired,
}: {
  pharmacyId: string;
  detail: PharmacyOrderDetail;
  onChanged: (message?: string) => Promise<void>;
  /** Aviso (toast) cuando la RPC exige valorar líneas antes de devolver. */
  onValuationRequired?: (message: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [qty, setQty] = React.useState<Record<string, string>>({});
  const [reason, setReason] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setQty({});
    setReason('');
    setConfirmed(false);
    setError(null);
  }, [detail.id, detail.updatedAt]);

  const history = detail.returns ?? [];
  const returnable = detail.items.filter(
    (i) =>
      returnableQuantity({
        id: i.id,
        quantity: i.quantity,
        returnedQuantity: i.returnedQuantity,
      }) > 0
  );

  const items = returnable.map((i) => {
    const raw = String(qty[i.id] ?? '').trim();
    return {
      itemId: i.id,
      quantity: raw === '' ? 0 : /^\d+$/.test(raw) ? Number(raw) : Number.NaN,
    };
  });

  const validated = validateReturnRequest({
    items,
    reason,
    lines: detail.items.map((i) => ({
      id: i.id,
      quantity: i.quantity,
      returnedQuantity: i.returnedQuantity,
    })),
  });

  const estimate =
    items.reduce((acc, it) => {
      const line = detail.items.find((i) => i.id === it.itemId);
      if (!line || !Number.isFinite(it.quantity) || it.quantity <= 0) return acc;
      return acc + Math.round(line.unitPrice * it.quantity * 100);
    }, 0) / 100;

  async function submit() {
    if (!validated.ok) {
      setError(validated.message);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await registerPharmacyOrderReturnAction({
      pharmacyId,
      orderId: detail.id,
      items: validated.items,
      reason: validated.reason,
    });
    if (!result.ok) {
      setError(result.error);
      if (result.code === 'valuation_required') {
        onValuationRequired?.(result.error);
      }
      setBusy(false);
      return;
    }
    setOpen(false);
    await onChanged(
      `Devolución ${result.kind === 'total' ? 'total' : 'parcial'} registrada: ${formatEuro(result.totalAmount, detail.currency)}. No se ha realizado ninguna transferencia automática.`
    );
    setBusy(false);
  }

  if (returnable.length === 0 && history.length === 0) return null;

  const historyBlock =
    history.length > 0 ? (
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Histórico de devoluciones
        </p>
        <ul className="space-y-2">
          {history.map((ret) => (
            <li
              key={ret.id}
              className="rounded-md border border-border/80 bg-muted/20 px-2.5 py-2 text-xs"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-foreground">
                  {ret.kind === 'total' ? 'Total' : 'Parcial'} ·{' '}
                  {formatEuro(ret.totalAmount, detail.currency)}
                </span>
                <span className="text-muted-foreground">
                  {formatReturnWhen(ret.createdAt)}
                </span>
              </div>
              <p className="mt-0.5 text-muted-foreground">
                Autor:{' '}
                <span className="text-foreground">
                  {ret.actorLabel ?? 'Usuario de farmacia'}
                </span>
              </p>
              {ret.reason ? (
                <p className="mt-0.5 text-muted-foreground">
                  Motivo: {ret.reason}
                </p>
              ) : null}
              <ul className="mt-1.5 space-y-0.5 border-t border-border/60 pt-1.5">
                {ret.items.map((line) => (
                  <li
                    key={`${ret.id}-${line.itemId}`}
                    className="flex justify-between gap-2"
                  >
                    <span className="min-w-0 truncate">
                      {line.quantity}× {line.productName}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {formatEuro(line.lineAmount, detail.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  if (returnable.length === 0) {
    return <div className="space-y-3">{historyBlock}</div>;
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {historyBlock}
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
          >
            Devolución
          </Button>
          <p className="text-xs text-muted-foreground">
            Registra la devolución de productos de este pedido (parcial o
            total). No se admiten cantidades superiores a las disponibles.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {historyBlock}
      <div className="space-y-3 rounded-lg border border-border p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">Registrar devolución</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            Cerrar
          </Button>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Producto</th>
                <th className="px-3 py-2 font-medium">P. aplicado</th>
                <th className="px-3 py-2 font-medium">Devolvibles</th>
                <th className="px-3 py-2 font-medium">Devolver</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {returnable.map((item) => {
                const max = returnableQuantity({
                  id: item.id,
                  quantity: item.quantity,
                  returnedQuantity: item.returnedQuantity,
                });
                return (
                  <tr key={item.id}>
                    <td className="px-3 py-2 align-top">{item.productName}</td>
                    <td className="px-3 py-2 align-top text-xs tabular-nums">
                      {formatEuro(item.unitPrice, detail.currency)}
                    </td>
                    <td className="px-3 py-2 align-top tabular-nums">
                      {max} / {item.quantity}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <Input
                        type="number"
                        min={0}
                        max={max}
                        step={1}
                        placeholder="0"
                        aria-label={`Unidades a devolver ${item.productName}`}
                        disabled={busy}
                        value={qty[item.id] ?? ''}
                        onChange={(e) => {
                          setConfirmed(false);
                          setError(null);
                          const raw = e.target.value;
                          if (raw === '') {
                            setQty((prev) => ({ ...prev, [item.id]: '' }));
                            return;
                          }
                          if (!/^\d+$/.test(raw)) {
                            setQty((prev) => ({ ...prev, [item.id]: raw }));
                            return;
                          }
                          const n = Number(raw);
                          const capped = Math.min(Math.max(0, n), max);
                          setQty((prev) => ({
                            ...prev,
                            [item.id]: String(capped),
                          }));
                        }}
                        className="h-8 w-20 text-xs"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="space-y-1">
          <label
            className="text-xs font-medium"
            htmlFor={`return-reason-${detail.id}`}
          >
            Motivo (obligatorio)
          </label>
          <Input
            id={`return-reason-${detail.id}`}
            type="text"
            maxLength={MAX_RETURN_REASON_LENGTH}
            placeholder="Ej.: producto equivocado"
            disabled={busy}
            value={reason}
            onChange={(e) => {
              setConfirmed(false);
              setReason(e.target.value);
            }}
            className="h-8 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold tabular-nums">
            Importe a devolver: {formatEuro(estimate, detail.currency)}
          </p>
          <p className="text-xs text-muted-foreground">
            No se realiza ninguna transferencia bancaria automática.
          </p>
        </div>

        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={confirmed}
            disabled={busy || !validated.ok}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          <span>
            Confirmo registrar esta devolución del pedido #{detail.displayNumber}.
            Una devolución total de un pedido cobrado pasa a «Reembolsado».
          </span>
        </label>

        <Button
          type="button"
          size="sm"
          disabled={busy || !validated.ok || !confirmed}
          onClick={() => void submit()}
        >
          Registrar devolución
        </Button>

        {error ? (
          <p className="text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
