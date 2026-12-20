'use client';

import * as React from 'react';
import Link from 'next/link';

import { listProductCatalogHistoryAction } from '@/app/f/[pharmacyId]/catalogo/actions';
import {
  CATALOG_HISTORY_UNAVAILABLE,
  catalogHistoryActorLine,
  catalogHistoryFieldLabel,
  catalogHistoryOperationLabel,
  catalogHistoryOriginLabel,
  formatCatalogHistoryDateTime,
  formatCatalogHistoryFieldValue,
} from '@/lib/pharmacies/catalog-history';
import { Button } from '@/components/ui/button';
import {
  catalogHistoryHref,
  type CatalogHistorySurface,
} from '@/lib/pharmacies/catalog-history-paths';

export function ProductCatalogHistoryPanel({
  pharmacyId,
  productId,
  historySurface = 'tenant',
}: {
  pharmacyId: string;
  productId: string;
  historySurface?: CatalogHistorySurface;
}) {
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [total, setTotal] = React.useState(0);
  const [items, setItems] = React.useState<
    Array<{
      eventId: string;
      occurredAt: string;
      actorDisplayName: string;
      actorRoleKey: string | null;
      operationType: string;
      origin: string;
      importJobId: string | null;
      sourceFilename: string | null;
      fields: Array<{
        fieldKey: string;
        oldValue: string | null;
        newValue: string | null;
      }>;
    }>
  >([]);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void listProductCatalogHistoryAction(pharmacyId, productId, page).then(
      (res) => {
        if (cancelled) return;
        setLoading(false);
        if (!res.ok) {
          setError(res.error);
          setItems([]);
          setTotal(0);
          return;
        }
        setError(null);
        setItems(res.items);
        setTotal(res.total);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [pharmacyId, productId, page]);

  if (loading) {
    return <p className="text-sm text-muted-foreground">Cargando historial…</p>;
  }
  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Todavía no hay cambios registrados para este producto.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ol className="space-y-3">
        {items.map((item) => (
          <li
            key={item.eventId}
            className="rounded-lg border border-[#C5CCD3]/70 bg-[#F7F9FA] p-3 text-sm"
          >
            <p className="font-medium">
              {formatCatalogHistoryDateTime(item.occurredAt)}
            </p>
            <p className="text-muted-foreground">
              {catalogHistoryActorLine(
                item.actorDisplayName,
                item.actorRoleKey
              )}
            </p>
            <p>
              {catalogHistoryOperationLabel(
                item.operationType,
                item.fields.length
              )}
              {' · '}
              {catalogHistoryOriginLabel(item.origin)}
            </p>
            {item.fields.length === 0 ? (
              <p className="text-muted-foreground">
                {CATALOG_HISTORY_UNAVAILABLE}
              </p>
            ) : (
              <ul className="mt-2 space-y-1">
                {item.fields.map((field) => (
                  <li key={field.fieldKey}>
                    <span className="font-medium">
                      {catalogHistoryFieldLabel(field.fieldKey)}
                    </span>
                    {': '}
                    {formatCatalogHistoryFieldValue(
                      field.fieldKey,
                      field.oldValue
                    )}
                    {' → '}
                    {formatCatalogHistoryFieldValue(
                      field.fieldKey,
                      field.newValue
                    )}
                  </li>
                ))}
              </ul>
            )}
            {item.importJobId ? (
              <Button asChild variant="link" className="h-auto px-0">
                <Link
                  href={catalogHistoryHref(pharmacyId, historySurface, {
                    tab: 'imports',
                    job: item.importJobId,
                  })}
                >
                  Ver importación
                  {item.sourceFilename ? ` · ${item.sourceFilename}` : ''}
                </Link>
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      {total > 25 ? (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page * 25 >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      ) : null}
    </div>
  );
}
