'use client';

import * as React from 'react';
import Link from 'next/link';

import {
  confirmDocumentaryImportAction,
  controlDocumentaryJobAction,
  downloadDocumentaryReportAction,
  estimateDocumentaryImportAction,
  loadDocumentaryImportAction,
  processDocumentaryImportAction,
  revertDocumentaryImportAction,
  reviewDocumentaryImageAction,
  reviewDocumentaryImportAction,
  startDocumentaryImportAction,
} from '@/app/(app)/catalogo/importar-ia-acciones';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { UNIVERSAL_PROVIDER_TYPES, UNIVERSAL_REUSE_RIGHTS, providerLabel, reuseLabel } from '@/lib/catalog/universal-import';

type Board = {
  board: Record<string, unknown> | null;
  rows: Array<Record<string, unknown>>;
  fields: Array<Record<string, unknown>>;
  images: Array<Record<string, unknown>>;
};

export function DocImportWizard({ active, importId }: { active: boolean; importId?: string }) {
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [estimate, setEstimate] = React.useState<string | null>(null);
  const [currentId, setCurrentId] = React.useState(importId ?? '');
  const [board, setBoard] = React.useState<Board | null>(null);
  const [filter, setFilter] = React.useState({
    brand: '',
    laboratory: '',
    category: '',
    status: '',
    image: '',
    description: '',
    confidence: '',
    change: '',
  });
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (importId) void refresh(importId);
  }, [importId]);

  async function refresh(id: string) {
    const loaded = await loadDocumentaryImportAction(id);
    if (loaded.ok) setBoard(loaded.data as Board);
  }

  if (!active && !currentId) return null;

  const counts = ((board?.board?.counts ?? {}) as Record<string, number>);
  const job = (board?.board?.job ?? null) as Record<string, unknown> | null;
  const rows = (board?.rows ?? []).filter((row) => {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    if (filter.status && row.status !== filter.status) return false;
    if (filter.brand && !String(payload.brand ?? '').toLowerCase().includes(filter.brand.toLowerCase())) return false;
    if (filter.laboratory && !String(payload.laboratory ?? '').toLowerCase().includes(filter.laboratory.toLowerCase())) return false;
    if (filter.category && !String(payload.category ?? '').toLowerCase().includes(filter.category.toLowerCase())) return false;
    if (filter.confidence && Number(row.confidence ?? 0) < Number(filter.confidence)) return false;
    if (filter.change && String(row.status) !== filter.change && String(row.match_kind ?? '') !== filter.change) return false;
    if (filter.description === 'con' && !payload.description) return false;
    if (filter.description === 'sin' && payload.description) return false;
    const hasImage = (board?.images ?? []).some((image) => image.row_id === row.id);
    if (filter.image === 'con' && !hasImage) return false;
    if (filter.image === 'sin' && hasImage) return false;
    return true;
  });

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-medium">Importar catálogo con IA</h2>
          <p className="text-sm text-muted-foreground">
            El análisis no modifica el Maestro. Los precios, el stock y las condiciones comerciales se ignoran.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/catalogo?seccion=sincronizacion">Cerrar</Link>
        </Button>
      </div>

      {!currentId ? (
        <form
          ref={formRef}
          className="grid gap-3 md:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!formRef.current) return;
            setBusy(true);
            setError(null);
            const data = new FormData(formRef.current);
            const estimated = await estimateDocumentaryImportAction(data);
            if (!estimated.ok) {
              setBusy(false);
              setError(estimated.error);
              return;
            }
            setEstimate(`Coste estimado de IA: ${estimated.estimate.estimatedEur.toFixed(4)} €. Techo: ${estimated.estimate.ceilingEur.toFixed(4)} €.`);
            if (data.get('aceptarEstimacion') !== '1') {
              setBusy(false);
              setError('Revisa la estimación y marca la aceptación antes de analizar.');
              return;
            }
            const started = await startDocumentaryImportAction(data);
            if (!started.ok) {
              setBusy(false);
              setError(started.error);
              return;
            }
            setCurrentId(started.id);
            const processed = await processDocumentaryImportAction(started.id);
            setBusy(false);
            if (!processed.ok) {
              setError(processed.error);
              return;
            }
            await refresh(started.id);
          }}
        >
          <label className="text-sm">Proveedor<Input name="sourceName" required placeholder="Laboratorio ficticio de prueba" /></label>
          <label className="text-sm">Tipo de proveedor
            <select name="providerType" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="laboratory">
              {UNIVERSAL_PROVIDER_TYPES.map((item) => <option key={item} value={item}>{providerLabel(item)}</option>)}
            </select>
          </label>
          <label className="text-sm">Laboratorio<Input name="laboratory" required /></label>
          <label className="text-sm">Marca opcional<Input name="brand" /></label>
          <label className="text-sm">Fecha del catálogo<Input name="catalogOn" type="date" /></label>
          <label className="text-sm">Edición<Input name="edition" placeholder="2026-1" /></label>
          <label className="text-sm">Tipo de documento
            <select name="documentType" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="catalog">
              <option value="catalog">Catálogo</option>
              <option value="technical_sheet">Ficha técnica</option>
              <option value="photo_pack">Paquete de fotografías</option>
              <option value="other">Otro</option>
            </select>
          </label>
          <label className="text-sm">Derechos de textos
            <select name="rights" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="unreviewed">
              {UNIVERSAL_REUSE_RIGHTS.map((item) => <option key={item} value={item}>{reuseLabel(item)}</option>)}
            </select>
          </label>
          <label className="text-sm">Derechos de imágenes
            <select name="imageRights" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="unreviewed">
              {UNIVERSAL_REUSE_RIGHTS.map((item) => <option key={item} value={item}>{reuseLabel(item)}</option>)}
            </select>
          </label>
          <label className="text-sm">Alcance de la autorización<Input name="scope" placeholder="Uso interno del Maestro" /></label>
          <label className="text-sm">Vencimiento<Input name="expiresOn" type="date" /></label>
          <label className="text-sm">Límite máximo de IA (€)<Input name="maxEur" type="number" step="0.01" defaultValue="0.50" /></label>
          <label className="text-sm md:col-span-2">Catálogo PDF, XLSX, CSV o ZIP<Input name="catalog" type="file" required accept=".pdf,.xlsx,.csv,.zip" /></label>
          <label className="text-sm">ZIP de fotografías opcional<Input name="photos" type="file" accept=".zip" /></label>
          <label className="text-sm">Documento acreditativo<Input name="authorization" type="file" accept=".pdf,.png,.jpg,.jpeg" /></label>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="usarIa" value="1" /> Usar IA solo si el proceso convencional no basta
          </label>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="aceptarEstimacion" value="1" /> Acepto la estimación y el límite máximo antes de procesar
          </label>
          {estimate ? <p className="text-sm md:col-span-2">{estimate}</p> : null}
          <div className="md:col-span-2">
            <Button type="submit" disabled={busy}>{busy ? 'Analizando…' : 'Guardar y analizar'}</Button>
          </div>
        </form>
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      {currentId && board ? (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ['Detectados', counts.detected],
              ['Existentes', counts.existing],
              ['Enriquecidas', counts.enriched],
              ['Nuevos', counts.new],
              ['Fotografías', counts.photos],
              ['Descripciones', counts.descriptions],
              ['Duplicados', counts.duplicates],
              ['Conflictos', counts.conflicts],
              ['Revisión', counts.review],
              ['Medicamentos excluidos', counts.medicines],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-md border p-2 text-sm">
                <div className="text-muted-foreground">{label}</div>
                <div className="text-lg font-medium">{Number(value ?? 0)}</div>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Coste estimado: {String(job?.estimatedEur ?? 0)} € · Coste real: {String(job?.spentEur ?? 0)} € · Estado: {String(board.board?.status ?? '')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Input placeholder="Marca" value={filter.brand} onChange={(event) => setFilter({ ...filter, brand: event.target.value })} />
            <Input placeholder="Laboratorio" value={filter.laboratory} onChange={(event) => setFilter({ ...filter, laboratory: event.target.value })} />
            <Input placeholder="Categoría" value={filter.category} onChange={(event) => setFilter({ ...filter, category: event.target.value })} />
            <Input placeholder="Confianza mínima" value={filter.confidence} onChange={(event) => setFilter({ ...filter, confidence: event.target.value })} />
            <select className="rounded-md border px-2 py-2 text-sm" value={filter.change} onChange={(event) => setFilter({ ...filter, change: event.target.value })}>
              <option value="">Tipo de modificación</option>
              <option value="enriched">Enriquecimiento</option>
              <option value="new">Alta</option>
              <option value="existing">Sin cambios</option>
              <option value="cn">Coincidencia por CN</option>
              <option value="ean">Coincidencia por EAN</option>
            </select>
            <select className="rounded-md border px-2 py-2 text-sm" value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value })}>
              <option value="">Estado</option>
              <option value="existing">Existente</option>
              <option value="enriched">Enriquecida</option>
              <option value="new">Nueva</option>
              <option value="review">Revisión</option>
              <option value="conflict">Conflicto</option>
              <option value="medicine">Medicamento</option>
            </select>
            <select className="rounded-md border px-2 py-2 text-sm" value={filter.image} onChange={(event) => setFilter({ ...filter, image: event.target.value })}>
              <option value="">Imagen</option>
              <option value="con">Con imagen</option>
              <option value="sin">Sin imagen</option>
            </select>
            <select className="rounded-md border px-2 py-2 text-sm" value={filter.description} onChange={(event) => setFilter({ ...filter, description: event.target.value })}>
              <option value="">Descripción</option>
              <option value="con">Con descripción</option>
              <option value="sin">Sin descripción</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2">Fila</th>
                  <th className="p-2">Estado</th>
                  <th className="p-2">CN</th>
                  <th className="p-2">Nombre</th>
                  <th className="p-2">Antes / después</th>
                  <th className="p-2">Confianza</th>
                  <th className="p-2">Revisión</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const payload = (row.payload ?? {}) as Record<string, unknown>;
                  const changes = Array.isArray(payload.changes) ? payload.changes as Array<Record<string, unknown>> : [];
                  return (
                    <tr key={String(row.id)} className="border-b align-top">
                      <td className="p-2">{String(row.row_index)}</td>
                      <td className="p-2">{String(row.status)}</td>
                      <td className="p-2">{String(payload.cn ?? '—')}</td>
                      <td className="p-2">{String(payload.name ?? '—')}</td>
                      <td className="p-2">
                        {changes.slice(0, 3).map((change) => (
                          <div key={String(change.field)}>{String(change.field)}: {String(change.before ?? '∅')} → {String(change.after ?? '∅')}</div>
                        ))}
                      </td>
                      <td className="p-2">{Number(row.confidence ?? 0).toFixed(2)}</td>
                      <td className="p-2">
                        <div className="flex flex-wrap gap-1">
                          <Button variant="outline" onClick={() => reviewDocumentaryImportAction(currentId, 'approve', [String(row.id)]).then(() => refresh(currentId))}>Aprobar</Button>
                          <Button variant="outline" onClick={() => reviewDocumentaryImportAction(currentId, 'reject', [String(row.id)]).then(() => refresh(currentId))}>Rechazar</Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(board.images ?? []).length ? (
            <div className="space-y-2 text-sm">
              <p className="font-medium">Fotografías recuperadas</p>
              {(board.images ?? []).map((image) => (
                <div key={String(image.id)} className="flex flex-wrap items-center gap-2 border-b py-1">
                  <span>{String(image.file_name)} · {String(image.image_kind)} · {String(image.quality)} · {String(image.correspondence)}</span>
                  <Button variant="outline" onClick={() => reviewDocumentaryImageAction(currentId, String(image.id), 'select').then(() => refresh(currentId))}>Seleccionar</Button>
                  <Button variant="outline" onClick={() => reviewDocumentaryImageAction(currentId, String(image.id), 'withdraw').then(() => refresh(currentId))}>Retirar</Button>
                </div>
              ))}
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">
            La confirmación solo aplica filas aprobadas. Una confianza alta de IA no equivale a verificación. Los derechos pendientes bloquean la confirmación.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => reviewDocumentaryImportAction(currentId, 'approve_verified', []).then(() => refresh(currentId))}>Aprobar coincidencias verificadas</Button>
            <Button variant="outline" onClick={() => confirmDocumentaryImportAction(currentId, 'empty').then((result) => { if (!result.ok) setError(result.error); else refresh(currentId); })}>Aceptar solo campos vacíos</Button>
            <Button variant="outline" onClick={() => confirmDocumentaryImportAction(currentId, 'photos').then((result) => { if (!result.ok) setError(result.error); else refresh(currentId); })}>Aceptar solo fotografías</Button>
            <Button variant="outline" onClick={() => confirmDocumentaryImportAction(currentId, 'descriptions').then((result) => { if (!result.ok) setError(result.error); else refresh(currentId); })}>Aceptar solo descripciones</Button>
            <Button onClick={() => confirmDocumentaryImportAction(currentId, 'all').then((result) => { if (!result.ok) setError(result.error); else refresh(currentId); })}>Confirmar importación</Button>
            <Button variant="outline" onClick={() => revertDocumentaryImportAction(currentId).then((result) => { if (!result.ok) setError(result.error); else refresh(currentId); })}>Revertir importación</Button>
            <Button variant="outline" onClick={() => controlDocumentaryJobAction(currentId, 'cancelled')}>Cancelar</Button>
            <Button variant="outline" onClick={() => controlDocumentaryJobAction(currentId, 'queued').then(() => refresh(currentId))}>Reanudar</Button>
            <Button variant="outline" onClick={async () => {
              const report = await downloadDocumentaryReportAction(currentId);
              if (!report.ok) return;
              const blob = Uint8Array.from(atob(report.base64), (char) => char.charCodeAt(0));
              const url = URL.createObjectURL(new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
              const link = document.createElement('a');
              link.href = url;
              link.download = report.fileName;
              link.click();
            }}>Descargar informe XLSX</Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
