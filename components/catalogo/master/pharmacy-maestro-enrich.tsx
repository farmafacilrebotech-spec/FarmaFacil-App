'use client';

import * as React from 'react';

import {
  applyPharmacyMaestroEnrichAction,
  previewPharmacyMaestroEnrichAction,
} from '@/app/(app)/catalogo/farmacia-maestro-acciones';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function PharmacyMaestroEnrich({ pharmacyId }: { pharmacyId: string }) {
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [rows, setRows] = React.useState<Array<Record<string, unknown>>>([]);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [fields, setFields] = React.useState<string[]>(['description', 'brand', 'category']);

  async function load() {
    const preview = await previewPharmacyMaestroEnrichAction(pharmacyId);
    if (!preview.ok) {
      setError(preview.error);
      return;
    }
    const list = Array.isArray((preview.preview as { rows?: unknown }).rows)
      ? ((preview.preview as { rows: Array<Record<string, unknown>> }).rows)
      : [];
    setRows(list);
    setOpen(true);
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" onClick={() => void load()}>
        Completar catálogo desde el Maestro
      </Button>
      {open ? (
        <Card className="space-y-3 p-3">
          <p className="text-sm text-muted-foreground">
            Solo coincidencias por identificadores verificados. Precio, stock, disponibilidad y visibilidad no cambian.
          </p>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-3 text-sm">
            {['name', 'description', 'brand', 'category', 'photo', 'synonyms', 'tags'].map((field) => (
              <label key={field} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={fields.includes(field)}
                  onChange={(event) => setFields(event.target.checked ? [...fields, field] : fields.filter((item) => item !== field))}
                />
                {field}
              </label>
            ))}
          </div>
          <div className="max-h-64 overflow-auto text-sm">
            {rows.length === 0 ? <p>No hay mejoras disponibles con identificadores verificados.</p> : null}
            {rows.map((row) => (
              <label key={String(row.productId)} className="flex items-start gap-2 border-b py-1">
                <input
                  type="checkbox"
                  checked={selected.includes(String(row.productId))}
                  onChange={(event) => {
                    const id = String(row.productId);
                    setSelected(event.target.checked ? [...selected, id] : selected.filter((item) => item !== id));
                  }}
                />
                <span>
                  {String(row.nationalCode ?? '')} · {String(row.name ?? '')} → {String(row.masterName ?? '')}
                  <span className="block text-muted-foreground">Precio {String(row.price)} · Stock {String(row.stock)} se conservan</span>
                </span>
              </label>
            ))}
          </div>
          <Button
            type="button"
            disabled={!selected.length}
            onClick={async () => {
              const result = await applyPharmacyMaestroEnrichAction(pharmacyId, selected, fields);
              if (!result.ok) setError(result.error);
              else await load();
            }}
          >
            Incorporar selección
          </Button>
        </Card>
      ) : null}
    </div>
  );
}
