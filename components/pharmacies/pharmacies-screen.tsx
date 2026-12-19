'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Download, FileSpreadsheet, Plus, Upload } from 'lucide-react';

import {
  commitPharmacyImportAction,
  downloadPharmacyRosterTemplateAction,
  exportPharmaciesRosterAction,
  previewPharmacyImportAction,
} from '@/app/(app)/farmacias/roster-actions';
import { PharmaciesTable } from '@/components/pharmacies/pharmacies-table';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PharmacyRosterPreviewRow } from '@/lib/pharmacies/pharmacy-roster';
import type { PharmacyListItem } from '@/lib/pharmacies/types';

function downloadBase64(filename: string, base64: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function PharmaciesScreen({
  pharmacies,
}: {
  pharmacies: PharmacyListItem[];
}) {
  const router = useRouter();
  const [visible, setVisible] = React.useState(pharmacies);
  const [importOpen, setImportOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<PharmacyRosterPreviewRow[] | null>(
    null
  );
  const [message, setMessage] = React.useState<string | null>(null);

  const onVisibleRows = React.useCallback((rows: PharmacyListItem[]) => {
    setVisible((current) => {
      const next = rows.map((row) => row.id).join('\n');
      const prev = current.map((row) => row.id).join('\n');
      return next === prev ? current : rows;
    });
  }, []);

  async function onTemplate() {
    setBusy('template');
    setError(null);
    const result = await downloadPharmacyRosterTemplateAction();
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    downloadBase64(result.filename, result.base64);
  }

  async function onExport() {
    setBusy('export');
    setError(null);
    const result = await exportPharmaciesRosterAction(visible.map((row) => row.id));
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    downloadBase64(result.filename, result.base64);
    setMessage(
      result.count === 0
        ? 'El filtro no tiene farmacias. Se ha descargado la plantilla vacía.'
        : `Exportadas ${result.count} farmacias con el filtro actual.`
    );
  }

  async function onFile(file: File) {
    setBusy('preview');
    setError(null);
    setMessage(null);
    setPreview(null);
    const body = new FormData();
    body.set('file', file);
    const result = await previewPharmacyImportAction(body);
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPreview(result.rows);
  }

  async function onConfirm() {
    if (!preview || preview.some((row) => row.issues.length > 0)) return;
    setBusy('commit');
    setError(null);
    const result = await commitPharmacyImportAction(preview.map((row) => row.input));
    setBusy(null);
    if (!result.ok) {
      setError(result.error);
      if (result.created > 0) router.refresh();
      return;
    }
    setImportOpen(false);
    setPreview(null);
    setMessage(
      result.created === 1
        ? 'Se ha registrado 1 farmacia, sin plan ni cobro.'
        : `Se han registrado ${result.created} farmacias, sin plan ni cobro.`
    );
    router.refresh();
  }

  const blocked = preview?.filter((row) => row.issues.length > 0).length ?? 0;
  const ready = preview ? preview.length - blocked : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Farmacias"
        description="Gestiona todas las farmacias de tu red. La importación solo registra, sin activar plan ni cobro."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy != null}
              onClick={() => {
                setImportOpen(true);
                setPreview(null);
                setError(null);
              }}
            >
              <Upload className="h-4 w-4" /> Importar
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy != null}
              onClick={() => void onTemplate()}
            >
              <FileSpreadsheet className="h-4 w-4" /> Plantilla
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy != null}
              onClick={() => void onExport()}
            >
              <Download className="h-4 w-4" /> Exportar
            </Button>
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/farmacias/nueva">
                <Plus className="h-4 w-4" /> Nueva farmacia
              </Link>
            </Button>
          </>
        }
      />

      {error ? (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {message}
        </p>
      ) : null}

      <PharmaciesTable pharmacies={pharmacies} onVisibleRows={onVisibleRows} />

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Importar farmacias</DialogTitle>
            <DialogDescription>
              Revisa duplicados, formatos y campos obligatorios. Confirmar solo
              crea farmacias Registradas. No activa piloto, plan, contrato ni cobro.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onFile(file);
              }}
            />
            {preview ? (
              <>
                <p className="text-sm text-muted-foreground">
                  {ready} lista{ready === 1 ? '' : 's'} · {blocked} con errores
                </p>
                <ul className="max-h-72 space-y-2 overflow-y-auto text-sm">
                  {preview.map((row) => (
                    <li
                      key={row.row}
                      className="rounded-lg border border-border px-3 py-2"
                    >
                      <p className="font-medium">
                        Fila {row.row}: {row.input.name || 'Sin nombre'}
                      </p>
                      {row.issues.length === 0 ? (
                        <p className="text-emerald-700">Lista para registrar.</p>
                      ) : (
                        <ul className="mt-1 list-disc pl-4 text-destructive">
                          {row.issues.map((issue) => (
                            <li key={`${issue.field}-${issue.message}`}>
                              {issue.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Usa la plantilla. La primera hoja debe llamarse como en el
                archivo descargado y conservar los nombres de columna.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              disabled={
                busy != null || !preview || blocked > 0 || ready === 0
              }
              onClick={() => void onConfirm()}
            >
              {busy === 'commit' ? 'Registrando…' : 'Confirmar importación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
