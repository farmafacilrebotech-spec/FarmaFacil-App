'use client';

import * as React from 'react';
import { Search } from 'lucide-react';

import { searchPharmacyProductsForOrderAction } from '@/app/f/[pharmacyId]/pedidos/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { OrderProductSearchHit } from '@/lib/orders/search-products-for-order';

type Props = {
  pharmacyId: string;
  disabled?: boolean;
  /**
   * Solo si la farmacia tiene habilitada la visualización de stock
   * (mismo criterio que el catálogo: desactivado por defecto).
   * El stock nunca bloquea la selección.
   */
  showStock?: boolean;
  onPick: (product: OrderProductSearchHit, quantity: number) => void;
};

/**
 * Buscador de catálogo (nombre / marca / CN / EAN / SKU) para añadir líneas
 * al modificar un pedido. Stock informativo y no bloqueante; oculto salvo
 * `showStock`.
 */
export function OrderProductSearch({
  pharmacyId,
  disabled,
  showStock = false,
  onPick,
}: Props) {
  const [q, setQ] = React.useState('');
  const [qty, setQty] = React.useState('1');
  const [hits, setHits] = React.useState<OrderProductSearchHit[]>([]);
  const [selected, setSelected] = React.useState<OrderProductSearchHit | null>(
    null
  );
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const reqId = React.useRef(0);

  React.useEffect(() => {
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setError(null);
      return;
    }
    const id = ++reqId.current;
    const t = window.setTimeout(() => {
      void (async () => {
        setBusy(true);
        const result = await searchPharmacyProductsForOrderAction({
          pharmacyId,
          query: trimmed,
        });
        if (id !== reqId.current) return;
        setBusy(false);
        if (!result.ok) {
          setError(result.error);
          setHits([]);
          return;
        }
        setError(null);
        setHits(result.products);
      })();
    }, 280);
    return () => window.clearTimeout(t);
  }, [q, pharmacyId]);

  function addSelected() {
    if (!selected) return;
    const n = Number.parseInt(qty, 10);
    if (!Number.isSafeInteger(n) || n < 1 || n > 99) {
      setError('Cantidad entre 1 y 99.');
      return;
    }
    onPick(selected, n);
    setSelected(null);
    setQ('');
    setHits([]);
    setQty('1');
    setError(null);
  }

  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
      <p className="text-xs font-medium text-foreground">Añadir del catálogo</p>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[16rem] flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            disabled={disabled}
            onChange={(e) => {
              setQ(e.target.value);
              setSelected(null);
            }}
            placeholder="Nombre, marca, CN o EAN…"
            aria-label="Buscar producto del catálogo"
            className="h-8 pl-8 text-xs"
            autoComplete="off"
          />
        </div>
        <Input
          type="number"
          min={1}
          max={99}
          step={1}
          value={qty}
          disabled={disabled || !selected}
          onChange={(e) => setQty(e.target.value)}
          aria-label="Cantidad a añadir"
          className="h-8 w-20 text-xs"
        />
        <Button
          type="button"
          size="sm"
          className="h-8"
          disabled={disabled || !selected}
          onClick={addSelected}
        >
          Añadir
        </Button>
      </div>

      {busy ? (
        <p className="text-xs text-muted-foreground">Buscando…</p>
      ) : null}
      {error ? (
        <p className="text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {selected ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="outline">Seleccionado</Badge>
          <span className="font-medium">{selected.name}</span>
          <span className="tabular-nums text-muted-foreground">
            {selected.priceLabel}
          </span>
        </div>
      ) : null}

      {hits.length > 0 && !selected ? (
        <ul className="max-h-56 divide-y overflow-y-auto rounded-md border border-border bg-background text-xs">
          {hits.map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className="flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-muted/50"
                disabled={disabled}
                onClick={() => setSelected(hit)}
              >
                <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted/40 text-[10px] text-muted-foreground">
                  {hit.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={hit.imageUrl}
                      alt=""
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    'Sin img'
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground">
                    {hit.name}
                  </span>
                  <span className="mt-0.5 block text-muted-foreground">
                    {[hit.brand, hit.nationalCode && `CN ${hit.nationalCode}`, hit.ean && `EAN ${hit.ean}`]
                      .filter(Boolean)
                      .join(' · ') || 'Sin marca / código'}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-2">
                    <span
                      className={
                        hit.pricePending
                          ? 'font-medium text-amber-800'
                          : 'tabular-nums'
                      }
                    >
                      {hit.priceLabel}
                    </span>
                    {showStock ? (
                      <span className="text-muted-foreground">
                        Stock {hit.stock}
                        {hit.stock <= 0 ? ' (no bloquea)' : ''}
                      </span>
                    ) : null}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {q.trim().length >= 2 && !busy && hits.length === 0 && !error ? (
        <p className="text-xs text-muted-foreground">Sin resultados en el catálogo de esta farmacia.</p>
      ) : null}
    </div>
  );
}
