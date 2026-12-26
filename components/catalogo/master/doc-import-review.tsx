'use client';

import * as React from 'react';

import {
  applyReuseAuthorizationAction,
  authorizeCatalogAiProcessingAction,
  bulkUpdateDocumentaryRowsAction,
  confirmDocumentaryImportAction,
  createReuseAuthorizationAction,
  downloadDocumentaryReportAction,
  enrichDocumentaryImportAction,
  listReuseAuthorizationsAction,
  previewDocumentaryConfirmAction,
  processDocumentaryImportAction,
  revertDocumentaryImportAction,
  reviewDocumentaryImportAction,
  revokeReuseAuthorizationAction,
  updateDocumentaryRowAction,
} from '@/app/(app)/catalogo/importar-ia-acciones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import {
  REVIEW_COLUMNS,
  confirmPreview,
  fieldLabel,
  imageRightsPending,
  classificationIssues,
  indicatorCounts,
  matchesFilter,
  primaryImage,
  reviewTone,
  statusLabel,
  textRightsPending,
  visibleChanges,
  type ReviewColumnId,
  type ReviewFilter,
  type ReviewImage,
  type ReviewImportMeta,
  type ReviewRow,
} from '@/lib/catalog/doc-import/review-board';
import { REUSE_RIGHTS_UI_OPTIONS, reuseLabel } from '@/lib/catalog/universal-import';
import { CATALOG_AI_DISCLOSURE } from '@/lib/catalog/doc-import/ai-disclosure';
import { listCommercialCategories, listMasterAwareSubcategories, resolveCategoryLabel } from '@/lib/catalog/taxonomy';
import { listMasterFamilies } from '@/lib/catalog/master-taxonomy';
import { formatSourceLocator, formatSpanishPrice, normalizePresentationFormat, provenanceLabel } from '@/lib/catalog/presentation-format';
import { joinTagList, splitTagList } from '@/lib/catalog/search-lexicon';
import { reviewProductClassification } from '@/lib/catalog/classification-review';

type Board = {
  board: Record<string, unknown> | null;
  rows: Array<Record<string, unknown>>;
  fields: Array<Record<string, unknown>>;
  images: Array<Record<string, unknown>>;
};

type AuthorizationRow = {
  id: string;
  scopeKind: string;
  scopeValue: string;
  textRights: string;
  imageRights: string;
  publicationAllowed: boolean;
  channels: string[];
  evidenceEmail: string | null;
  grantedOn: string | null;
  expiresOn: string | null;
  applyFuture: boolean;
  revokedAt: string | null;
  actorName: string;
};

const PAGE_SIZE = 20;
const TONE_CLASS = {
  green: 'bg-emerald-50',
  yellow: 'bg-amber-50',
  red: 'bg-rose-50',
};

export function DocImportReview({
  importId,
  board,
  onRefresh,
  onError,
}: {
  importId: string;
  board: Board;
  onRefresh: () => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const [localRows, setLocalRows] = React.useState<ReviewRow[]>((board.rows ?? []) as unknown as ReviewRow[]);
  const images = (board.images ?? []) as unknown as ReviewImage[];
  const meta = readMeta(board.board);
  const rows = localRows;
  const counts = indicatorCounts(rows, images, meta);
  const [filter, setFilter] = React.useState<ReviewFilter>({
    query: '', indicator: '', tone: '', photo: '', description: '', cn: '', status: '',
  });
  const [sort, setSort] = React.useState<{ key: ReviewColumnId; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' });
  const [page, setPage] = React.useState(1);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState<string | null>(null);
  const [columns, setColumns] = React.useState<ReviewColumnId[]>(REVIEW_COLUMNS.map((column) => column.id));
  const [bulk, setBulk] = React.useState({ brand: '', laboratory: '', category: '' });
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [preview, setPreview] = React.useState<ReturnType<typeof confirmPreview> | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [view, setView] = React.useState<'table' | 'gallery' | 'compare'>('compare');
  const [authorizations, setAuthorizations] = React.useState<AuthorizationRow[]>([]);
  const [authOpen, setAuthOpen] = React.useState(false);

  React.useEffect(() => {
    setLocalRows((board.rows ?? []) as unknown as ReviewRow[]);
  }, [board.rows]);

  React.useEffect(() => {
    void listReuseAuthorizationsAction(importId).then((result) => {
      if (result.ok) setAuthorizations(result.rows as AuthorizationRow[]);
    });
  }, [importId, board.board]);

  const filtered = rows
    .filter((row) => matchesFilter(row, images, meta, filter))
    .sort((left, right) => compareRows(left, right, images, sort));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const openRow = rows.find((row) => row.id === openId) ?? null;
  const selectedSet = new Set(selected);

  React.useEffect(() => {
    setPage(1);
  }, [filter]);

  async function run(action: () => Promise<{ ok: boolean; error?: string; message?: string; updated?: number }>, optimistic?: () => void) {
    setBusy(true);
    onError(null);
    try {
      const result = await action();
      if (!result.ok) {
        onError(result.error ?? 'No se ha podido completar la acción.');
        setNotice(null);
        return;
      }
      optimistic?.();
      if (result.message) setNotice(result.message);
      await onRefresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : 'No se ha podido completar la acción.');
    } finally {
      setBusy(false);
    }
  }

  function markSelected(action: string) {
    if (action === 'approve' || action === 'approve_valid' || action === 'approve_verified') {
      const ids = action === 'approve_valid' ? rows.filter((row) => row.review_action !== 'rejected').map((row) => row.id) : selected;
      setLocalRows((current) => current.map((row) => ids.includes(row.id) ? { ...row, review_action: 'approved' } : row));
    } else if (action === 'reject') {
      setLocalRows((current) => current.map((row) => selected.includes(row.id) ? { ...row, review_action: 'rejected' } : row));
    } else if (action === 'undo') {
      const ids = selected.length ? selected : rows.map((row) => row.id);
      setLocalRows((current) => current.map((row) => ids.includes(row.id) ? { ...row, review_action: null } : row));
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            {String(board.board?.sourceName ?? '')} · {String(board.board?.fileName ?? '')} · {meta.actorName ?? 'Autor no informado'} · {formatWhen(meta.createdAt)}
          </p>
          <p className="text-sm text-muted-foreground">
            Textos: {labelRights(meta.rights)}. Imágenes: {labelRights(meta.imageRights)}.
            {textRightsPending(meta) ? ' Textos sin autorización de uso interno.' : ''}
            {imageRightsPending(meta) ? ' Imágenes sin autorización de uso interno.' : ''}
            Aprobar datos no incorpora ni publica. Los derechos no se conceden solos.
          </p>
        </div>
      </div>

      <CatalogAiAuthorizationPanel
        importId={importId}
        meta={meta}
        busy={busy}
        onBusy={setBusy}
        onError={onError}
        onNotice={setNotice}
        onRefresh={onRefresh}
      />

      {notice ? <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{notice}</p> : null}

      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ['detected', 'Detectados', counts.detected],
          ['approved', 'Aprobados', counts.approved],
          ['pending', 'Pendientes', counts.pending],
          ['pendingTextRights', 'Textos pendientes', counts.pendingTextRights],
          ['pendingImageRights', 'Imágenes pendientes', counts.pendingImageRights],
          ['pendingInternalIncorporation', 'Incorporación interna pendiente', counts.pendingInternalIncorporation],
          ['ready', 'Incorporables', counts.ready],
          ['conflicts', 'Conflictos', counts.conflicts],
          ['classificationCorrect', 'Correctos', counts.classificationCorrect],
          ['classificationDoubtful', 'Clasificación dudosa', counts.classificationDoubtful],
          ['missingCategory', 'Categoría inexistente', counts.missingCategory],
          ['incomplete', 'Información incompleta', counts.incomplete],
          ['discrepancy', 'Discrepancias IA / convencional', counts.discrepancy],
          ['withoutPhoto', 'Sin fotografía', counts.withoutPhoto],
          ['withoutCnEan', 'Sin CN o EAN', counts.withoutCnEan],
        ].map(([id, label, value]) => (
          <button
            key={String(id)}
            type="button"
            className={`rounded-md border px-2 py-1.5 text-left text-sm ${filter.indicator === id ? 'border-primary bg-primary/5' : ''}`}
            onClick={() => setFilter({ ...filter, indicator: filter.indicator === id ? '' : String(id) })}
          >
            <div className="text-muted-foreground">{label}</div>
            <div className="text-base font-medium">{Number(value)}</div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Buscar producto, código o marca" value={filter.query} onChange={(event) => setFilter({ ...filter, query: event.target.value })} />
        <select className="rounded-md border px-2 py-2 text-sm" value={filter.tone} onChange={(event) => setFilter({ ...filter, tone: event.target.value })}>
          <option value="">Todos los estados de revisión</option>
          <option value="green">Aprobados o aptos</option>
          <option value="yellow">Incompletos o pendientes</option>
          <option value="red">Conflictos o inconsistencias</option>
        </select>
        <Button variant="outline" onClick={() => setView(view === 'compare' ? 'table' : view === 'table' ? 'gallery' : 'compare')}>
          {view === 'compare' ? 'Vista tabla' : view === 'table' ? 'Vista galería' : 'Vista comparativa'}
        </Button>
        <details className="rounded-md border px-3 py-2 text-sm">
          <summary>Columnas</summary>
          <div className="mt-2 grid gap-1">
            {REVIEW_COLUMNS.filter((column) => !('locked' in column && column.locked)).map((column) => (
              <label key={column.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={columns.includes(column.id)}
                  onChange={(event) => setColumns(event.target.checked ? [...columns, column.id] : columns.filter((id) => id !== column.id))}
                />
                {column.label}
              </label>
            ))}
          </div>
        </details>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => setSelected(filtered.map((row) => row.id))}>Seleccionar filtrados ({filtered.length})</Button>
        <Button variant="outline" disabled={busy} onClick={() => setSelected([])}>Quitar selección</Button>
        <Button variant="outline" disabled={busy || selected.length === 0} onClick={() => run(() => reviewDocumentaryImportAction(importId, 'approve', selected), () => markSelected('approve'))}>Aprobar seleccionados</Button>
        <Button variant="outline" disabled={busy} onClick={() => run(() => reviewDocumentaryImportAction(importId, 'approve_valid', []), () => markSelected('approve_valid'))}>Aprobar todos los válidos</Button>
        <Button variant="outline" disabled={busy || selected.length === 0} onClick={() => run(() => reviewDocumentaryImportAction(importId, 'reject', selected), () => markSelected('reject'))}>Rechazar seleccionados</Button>
        <Button variant="outline" disabled={busy || selected.length === 0} onClick={() => run(() => reviewDocumentaryImportAction(importId, 'undo', selected), () => markSelected('undo'))}>Deshacer aprobación</Button>
        <Button variant="outline" disabled={busy || selected.length === 0} onClick={() => run(async () => {
          const targets = localRows.filter((row) => selected.includes(row.id) && (row.payload.categoryProposal || row.payload.category));
          let updated = 0;
          for (const row of targets) {
            const category = row.payload.category || row.payload.categoryProposal;
            if (!category) continue;
            const result = await updateDocumentaryRowAction(importId, row.id, {
              category,
              subcategory: row.payload.subcategory || '',
              family: row.payload.family || '',
              classificationAccepted: 'true',
            });
            if (result.ok) updated += 1;
          }
          return { ok: true as const, message: `${updated} clasificaciones aceptadas. El producto sigue pendiente de aprobación e incorporación.` };
        })}>Aceptar clasificación seleccionada</Button>
        <Button variant="outline" disabled={busy} onClick={() => setAuthOpen(!authOpen)}>Autorizaciones</Button>
      </div>

      {selected.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2 rounded-md border p-3">
          <label className="text-sm">Marca común<Input value={bulk.brand} onChange={(event) => setBulk({ ...bulk, brand: event.target.value })} /></label>
          <label className="text-sm">Laboratorio común<Input value={bulk.laboratory} onChange={(event) => setBulk({ ...bulk, laboratory: event.target.value })} /></label>
          <label className="text-sm">Categoría común<Input value={bulk.category} onChange={(event) => setBulk({ ...bulk, category: event.target.value })} /></label>
          <Button variant="outline" disabled={busy} onClick={() => run(() => bulkUpdateDocumentaryRowsAction(importId, selected, bulk))}>Aplicar a seleccionados</Button>
        </div>
      ) : null}

      {authOpen ? (
        <AuthorizationPanel
          importId={importId}
          meta={meta}
          sourceName={String(board.board?.sourceName ?? '')}
          fileName={String(board.board?.fileName ?? '')}
          rows={authorizations}
          busy={busy}
          onBusy={setBusy}
          onError={onError}
          onNotice={setNotice}
          onRefresh={async () => {
            const listed = await listReuseAuthorizationsAction(importId);
            if (listed.ok) setAuthorizations(listed.rows as AuthorizationRow[]);
            await onRefresh();
          }}
        />
      ) : null}

      {view === 'compare' ? (
        <div className="max-h-[72vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[1200px] text-left text-xs leading-tight">
            <thead className="sticky top-0 z-10 bg-background">
              <tr className="border-b">
                {['', 'Fotografía', 'Producto', 'Categoría', 'Subcategoría', 'Tipo', 'Incidencia', 'Procedencia', 'Confianza', 'Aceptar', 'Corregir'].map((label) => (
                  <th key={label} className="whitespace-nowrap px-2 py-1 font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const payload = row.payload ?? {};
                const image = primaryImage(row.id, images);
                const review = reviewProductClassification({
                  name: payload.name,
                  description: payload.description,
                  brand: payload.brand,
                  format: payload.format,
                  purpose: payload.purposeHint,
                  cn: payload.cn,
                  ean: payload.ean,
                  hasPhoto: Boolean(image),
                  pendingAuthorization: textRightsPending(meta) || imageRightsPending(meta),
                });
                const issues = classificationIssues(row, images, meta);
                return (
                  <tr key={row.id} className="border-b align-middle">
                    <td className="px-1.5 py-1">
                      <input type="checkbox" checked={selectedSet.has(row.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))} />
                    </td>
                    <td className="px-1.5 py-1">
                      {image ? <img src={`/catalogo/importaciones-ia/${importId}/imagen/${image.id}`} alt="" className="h-7 w-7 rounded object-cover" /> : 'Sin foto'}
                    </td>
                    <td className="max-w-[220px] truncate px-1.5 py-1 font-medium">{payload.supplierRef} · {payload.name}</td>
                    <td className="px-1.5 py-1">{review.conventional.category || payload.category || '—'}</td>
                    <td className="px-1.5 py-1">
                      {review.conventional.subcategory || (review.conventional.subcategoryProposal ? `Propuesta: ${review.conventional.subcategoryProposal}` : payload.subcategory || '—')}
                    </td>
                    <td className="px-1.5 py-1">{review.conventional.family || review.conventional.familyProposal || payload.family || '—'}</td>
                    <td className="max-w-[180px] truncate px-1.5 py-1">{issues.join(', ') || '—'}</td>
                    <td className="px-1.5 py-1">{payload.classificationAccepted ? 'Clasificación aceptada' : review.provenance}</td>
                    <td className="px-1.5 py-1" title={review.confidenceExplanation}>{Math.round(review.confidence * 100)} % heurística</td>
                    <td className="px-1.5 py-1">
                      <Button variant="outline" size="sm" className="h-7 px-2" disabled={busy} onClick={() => run(() => updateDocumentaryRowAction(importId, row.id, {
                        category: payload.category || review.conventional.category || '',
                        subcategory: payload.subcategory || review.conventional.subcategory || '',
                        family: payload.family || review.conventional.family || '',
                        classificationAccepted: 'true',
                      }))}>Aceptar</Button>
                    </td>
                    <td className="px-1.5 py-1">
                      <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => setOpenId(row.id)}>Corregir</Button>
                      <a className="ml-2 text-xs underline" href={`/catalogo/revision/${importId}/ficha/${row.id}`}>Ver ficha</a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {view === 'table' ? (
        <div className="max-h-[72vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[1100px] text-left text-xs leading-tight">
            <thead className="sticky top-0 z-10 bg-background">
              <tr className="border-b">
                {REVIEW_COLUMNS.filter((column) => columns.includes(column.id)).map((column) => (
                  <th key={column.id} className="whitespace-nowrap px-2 py-1 font-medium">
                    {column.id === 'select' ? (
                      <input
                        type="checkbox"
                        checked={visible.length > 0 && visible.every((row) => selectedSet.has(row.id))}
                        onChange={(event) => {
                          const ids = visible.map((row) => row.id);
                          setSelected(event.target.checked ? [...new Set([...selected, ...ids])] : selected.filter((id) => !ids.includes(id)));
                        }}
                      />
                    ) : (
                      <button type="button" onClick={() => setSort({ key: column.id, dir: sort.key === column.id && sort.dir === 'asc' ? 'desc' : 'asc' })}>
                        {column.label}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const payload = row.payload ?? {};
                const image = primaryImage(row.id, images);
                const tone = reviewTone(row, images);
                return (
                  <tr key={row.id} className={`h-9 border-b align-middle ${TONE_CLASS[tone]}`}>
                    {columns.includes('select') ? (
                      <td className="whitespace-nowrap px-1.5 py-0.5">
                        <input type="checkbox" checked={selectedSet.has(row.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))} />
                      </td>
                    ) : null}
                    {columns.includes('thumb') ? (
                      <td className="whitespace-nowrap px-1.5 py-0.5">
                        {image ? (
                          <button type="button" onClick={() => setZoom(image.id)}>
                            <img src={`/catalogo/importaciones-ia/${importId}/imagen/${image.id}`} alt="" className="h-7 w-7 rounded object-cover" />
                          </button>
                        ) : <span className="text-muted-foreground">Sin foto</span>}
                      </td>
                    ) : null}
                    {columns.includes('cn') ? <td className="whitespace-nowrap px-1.5 py-0.5">{payload.cn || '—'}</td> : null}
                    {columns.includes('ean') ? <td className="whitespace-nowrap px-1.5 py-0.5">{payload.ean || '—'}</td> : null}
                    {columns.includes('supplierRef') ? <td className="whitespace-nowrap px-1.5 py-0.5">{payload.supplierRef || '—'}</td> : null}
                    {columns.includes('name') ? (
                      <td className="max-w-[200px] truncate px-1.5 py-0.5">
                        <button type="button" className="truncate text-left font-medium" onClick={() => setOpenId(row.id)}>{payload.name || '—'}</button>
                      </td>
                    ) : null}
                    {columns.includes('brand') ? <td className="whitespace-nowrap px-1.5 py-0.5">{payload.brand || '—'}</td> : null}
                    {columns.includes('laboratory') ? <td className="max-w-[120px] truncate px-1.5 py-0.5">{payload.laboratory || meta.laboratory || '—'}</td> : null}
                    {columns.includes('format') ? (
                      <td className="whitespace-nowrap px-1.5 py-0.5">
                        {normalizePresentationFormat(payload.format) || payload.format || '—'}
                        {payload.channel ? <span className="ml-1 text-muted-foreground">· canal {payload.channel}</span> : null}
                      </td>
                    ) : null}
                    {columns.includes('category') ? (
                      <td className="max-w-[160px] truncate px-1.5 py-0.5">
                        {payload.category || (payload.categoryProposal ? `Propuesta: ${payload.categoryProposal}` : '—')}
                      </td>
                    ) : null}
                    {columns.includes('description') ? <td className="max-w-[180px] truncate px-1.5 py-0.5">{payload.description || '—'}</td> : null}
                    {columns.includes('recommendedPrice') ? <td className="whitespace-nowrap px-1.5 py-0.5">{formatSpanishPrice(payload.recommendedPrice)}</td> : null}
                    {columns.includes('status') ? <td className="whitespace-nowrap px-1.5 py-0.5">{statusLabel(row.status, row.review_action)}</td> : null}
                    {columns.includes('issues') ? <td className="max-w-[140px] truncate px-1.5 py-0.5">{(row.issues ?? []).join(' ') || '—'}</td> : null}
                    {columns.includes('edit') ? (
                      <td className="whitespace-nowrap px-1.5 py-0.5">
                        <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => setOpenId(row.id)}>Editar</Button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {visible.map((row) => {
            const image = primaryImage(row.id, images);
            const tone = reviewTone(row, images);
            return (
              <button
                key={row.id}
                type="button"
                className={`rounded-md border p-2 text-left ${TONE_CLASS[tone]}`}
                onClick={() => setOpenId(row.id)}
              >
                {image ? <img src={`/catalogo/importaciones-ia/${importId}/imagen/${image.id}`} alt="" className="mb-2 h-28 w-full rounded object-contain" /> : <div className="mb-2 flex h-28 items-center justify-center text-sm text-muted-foreground">Sin foto</div>}
                <div className="font-medium">{row.payload.name || 'Sin nombre'}</div>
                <div className="text-xs text-muted-foreground">{normalizePresentationFormat(row.payload.format) || row.payload.format || 'Sin presentación'} · {statusLabel(row.status, row.review_action)}</div>
                <div className="text-xs">{row.payload.recommendedPrice ? `PVPR ${formatSpanishPrice(row.payload.recommendedPrice)}` : 'PVPR no informado'}</div>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between text-sm">
        <span>{filtered.length} referencias · página {page} de {pages}</span>
        <div className="flex gap-2">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
          <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={async () => {
          setBusy(true);
          const result = await previewDocumentaryConfirmAction(importId);
          setBusy(false);
          if (!result.ok) {
            onError(result.error);
            return;
          }
          setPreview(result.preview);
          setConfirmOpen(true);
        }}>Revisar incorporación al Maestro</Button>
        <Button variant="outline" disabled={busy} onClick={() => run(() => revertDocumentaryImportAction(importId))}>Revertir lote</Button>
        <Button variant="outline" disabled={busy} onClick={() => run(async () => {
          const processed = await processDocumentaryImportAction(importId);
          return processed.ok ? { ok: true as const, message: 'Documento original reprocesado' } : processed;
        })}>Reprocesar documento original</Button>
        <Button variant="outline" disabled={busy} onClick={() => run(async () => {
          const enriched = await enrichDocumentaryImportAction(importId, 'conventional');
          if (!enriched.ok) return enriched;
          const extra = enriched.result.calls
            ? ` IA: ${enriched.result.calls} llamadas, ${Number(enriched.result.spentEur).toFixed(6)} €.`
            : enriched.result.reason
              ? ` ${enriched.result.reason}`
              : '';
          return { ok: true as const, message: `Clasificación y términos revisados en ${enriched.result.updated} referencias. No se han duplicado productos ni se ha llamado a la IA.${extra}` };
        })}>Revisar clasificación y términos</Button>
        <Button variant="outline" disabled={busy} onClick={async () => {
          const report = await downloadDocumentaryReportAction(importId);
          if (!report.ok) return;
          const blob = Uint8Array.from(atob(report.base64), (char) => char.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = report.fileName;
          link.click();
        }}>Descargar informe</Button>
      </div>

      <Sheet open={Boolean(openRow)} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          {openRow ? <ProductSheet key={openRow.id} importId={importId} row={openRow} images={images} meta={meta} onSaved={onRefresh} onError={onError} /> : null}
        </SheetContent>
      </Sheet>

      {zoom ? (
        <button type="button" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => setZoom(null)}>
          <img src={`/catalogo/importaciones-ia/${importId}/imagen/${zoom}`} alt="" className="max-h-full max-w-full rounded bg-white object-contain" />
        </button>
      ) : null}

      {confirmOpen && preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg space-y-2 rounded-md bg-background p-4 shadow-lg">
            <h3 className="font-medium">Resumen antes de incorporar al Maestro</h3>
            <p>Productos aprobados: {preview.aprobados}</p>
            <p>Incorporables al Maestro: {preview.incorporables}</p>
            <p>Bloqueados: {preview.bloqueados}{preview.motivoBloqueo ? ` · ${preview.motivoBloqueo}` : ''}</p>
            <p>Autorizados para publicación: {preview.autorizadosPublicacion}</p>
            <p>Pendientes de permisos: {preview.pendientesPermisos}</p>
            <p>Altas incorporables: {preview.altas}</p>
            <p>Enriquecimientos incorporables: {preview.enriquecimientos}</p>
            <p>Exclusiones: {preview.exclusiones}</p>
            <p>Conflictos: {preview.conflictos}</p>
            <p>Pendientes de revisión: {preview.pendientes}</p>
            <p>Publicación en farmacias: {preview.publicacionFarmacias}</p>
            {preview.bloqueados > 0 ? <p>Hay productos aprobados que siguen bloqueados. No se presentan como altas incorporables.</p> : null}
            {preview.textosPendientes ? <p>La autorización de textos sigue pendiente. No se incorpora contenido no autorizado.</p> : null}
            {preview.imagenesPendientes ? <p>La autorización de imágenes sigue pendiente. Las fotografías no se incorporan.</p> : null}
            <p className="text-sm text-muted-foreground">Esta acción no modifica precios, stock ni disponibilidad de farmacias. El historial, el autor y la reversión del lote se conservan.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setConfirmOpen(false)}>Seguir revisando</Button>
              <Button
                disabled={busy || preview.incorporables === 0}
                onClick={() => run(() => confirmDocumentaryImportAction(importId, 'all')).then(() => setConfirmOpen(false))}
              >
                Incorporar al Maestro
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AuthorizationPanel({
  importId,
  meta,
  sourceName,
  fileName,
  rows,
  busy,
  onBusy,
  onError,
  onNotice,
  onRefresh,
}: {
  importId: string;
  meta: ReviewImportMeta;
  sourceName: string;
  fileName: string;
  rows: AuthorizationRow[];
  busy: boolean;
  onBusy: (value: boolean) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
  onRefresh: () => Promise<void>;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  return (
    <div className="space-y-3 rounded-md border p-3">
      <h3 className="font-medium">Autorizaciones de reutilización</h3>
      <p className="text-sm text-muted-foreground">Registra el alcance, el documento y la vigencia. Nada se autoriza de forma automática. Las importaciones futuras solo quedan cubiertas si marcas ese alcance.</p>
      <form
        ref={formRef}
        className="grid gap-2 md:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!formRef.current) return;
          onBusy(true);
          const result = await createReuseAuthorizationAction(new FormData(formRef.current));
          onBusy(false);
          if (!result.ok) {
            onError(result.error);
            return;
          }
          onNotice('Autorización registrada. Aplícala expresamente a las referencias cubiertas.');
          formRef.current.reset();
          await onRefresh();
        }}
      >
        <input type="hidden" name="importId" value={importId} />
        <label className="text-sm">Alcance
          <select name="scopeKind" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="catalog">
            <option value="laboratory">Laboratorio</option>
            <option value="supplier">Proveedor</option>
            <option value="brand">Marca</option>
            <option value="catalog">Catálogo completo</option>
            <option value="product">Producto individual</option>
          </select>
        </label>
        <label className="text-sm">Valor del alcance<Input name="scopeValue" required placeholder={meta.laboratory || sourceName || fileName} /></label>
        <label className="text-sm">Derechos de textos
          <select name="textRights" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="unreviewed">
            {REUSE_RIGHTS_UI_OPTIONS.map((item) => <option key={item} value={item}>{reuseLabel(item)}</option>)}
          </select>
        </label>
        <label className="text-sm">Derechos de imágenes
          <select name="imageRights" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="unreviewed">
            {REUSE_RIGHTS_UI_OPTIONS.map((item) => <option key={item} value={item}>{reuseLabel(item)}</option>)}
          </select>
        </label>
        <label className="text-sm">Correo acreditativo<Input name="evidenceEmail" type="email" /></label>
        <label className="text-sm">Fecha<Input name="grantedOn" type="date" /></label>
        <label className="text-sm">Vigencia hasta<Input name="expiresOn" type="date" /></label>
        <label className="text-sm">Canales autorizados<Input name="channels" placeholder="maestro interno, farmacias" /></label>
        <label className="text-sm md:col-span-2">Alcance descrito<Input name="scopeText" placeholder="Uso interno del Maestro" /></label>
        <label className="text-sm md:col-span-2">Nota o correo de respaldo<Textarea name="evidenceNote" /></label>
        <label className="text-sm md:col-span-2">Documento acreditativo<Input name="document" type="file" accept=".pdf,.png,.jpg,.jpeg" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="publicationAllowed" value="1" /> Autoriza publicación en farmacias</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="applyFuture" value="1" /> Cubre importaciones futuras de este alcance</label>
        <div className="md:col-span-2">
          <Button type="submit" disabled={busy}>Registrar autorización</Button>
        </div>
      </form>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No hay autorizaciones registradas para este catálogo.</p> : (
        <ul className="space-y-2 text-sm">
          {rows.map((item) => (
            <li key={item.id} className="rounded-md border p-2">
              <p>{scopeLabel(item.scopeKind)} · {item.scopeValue} · textos {labelRights(item.textRights)} · imágenes {labelRights(item.imageRights)}</p>
              <p className="text-muted-foreground">{item.revokedAt ? 'Revocada' : 'Vigente'}{item.applyFuture ? ' · cubre importaciones futuras' : ''}{item.expiresOn ? ` · hasta ${item.expiresOn}` : ''}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" disabled={busy || Boolean(item.revokedAt)} onClick={async () => {
                  onBusy(true);
                  const result = await applyReuseAuthorizationAction(importId, item.id);
                  onBusy(false);
                  if (!result.ok) onError(result.error);
                  else {
                    onNotice('Autorización aplicada a las referencias cubiertas.');
                    await onRefresh();
                  }
                }}>Aplicar a este catálogo</Button>
                <Button variant="outline" size="sm" disabled={busy || Boolean(item.revokedAt)} onClick={async () => {
                  onBusy(true);
                  await revokeReuseAuthorizationAction(item.id);
                  onBusy(false);
                  onNotice('Autorización revocada.');
                  await onRefresh();
                }}>Revocar</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProductSheet({
  importId,
  row,
  images,
  meta,
  onSaved,
  onError,
}: {
  importId: string;
  row: ReviewRow;
  images: ReviewImage[];
  meta: ReviewImportMeta;
  onSaved: () => Promise<void>;
  onError: (message: string | null) => void;
}) {
  const image = primaryImage(row.id, images);
  const [form, setForm] = React.useState({
    cn: row.payload.cn ?? '',
    ean: row.payload.ean ?? '',
    supplierRef: row.payload.supplierRef ?? '',
    name: row.payload.name ?? '',
    brand: row.payload.brand ?? '',
    laboratory: row.payload.laboratory ?? meta.laboratory ?? '',
    format: normalizePresentationFormat(row.payload.format) ?? row.payload.format ?? '',
    category: row.payload.category ?? '',
    description: row.payload.description ?? '',
    purposeHint: row.payload.purposeHint ?? '',
    usageHint: row.payload.usageHint ?? '',
    synonyms: row.payload.synonyms ?? '',
    ingredients: row.payload.ingredients ?? '',
    keywords: row.payload.keywords ?? '',
    subcategory: row.payload.subcategory ?? '',
    family: row.payload.family ?? '',
    recommendedPrice: row.payload.recommendedPrice ?? '',
  });
  const changes = visibleChanges(row.payload);
  const categorySlug = resolveCategoryLabel(form.category)?.slug ?? '';
  const subcategoryOptions = listMasterAwareSubcategories(form.category);
  const familyOptions = listMasterFamilies(form.category, form.subcategory);
  return (
    <div className="space-y-3">
      <SheetHeader>
        <SheetTitle>{row.payload.name || 'Ficha del producto'}</SheetTitle>
      </SheetHeader>
      {image ? <img src={`/catalogo/importaciones-ia/${importId}/imagen/${image.id}`} alt="" className="max-h-56 w-full rounded object-contain" /> : <p>Sin fotografía asociada.</p>}
      <label className="block text-sm">Nombre<Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
      <FieldMeta sources={row.payload.fieldSources} field="nameNormalized" />
      <label className="block text-sm">CN<Input value={form.cn} onChange={(event) => setForm({ ...form, cn: event.target.value })} /></label>
      <label className="block text-sm">EAN<Input value={form.ean} onChange={(event) => setForm({ ...form, ean: event.target.value })} /></label>
      <label className="block text-sm">Código proveedor<Input value={form.supplierRef} onChange={(event) => setForm({ ...form, supplierRef: event.target.value })} /></label>
      <label className="block text-sm">Marca<Input value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} /></label>
      <label className="block text-sm">Laboratorio<Input value={form.laboratory} onChange={(event) => setForm({ ...form, laboratory: event.target.value })} /></label>
      <label className="block text-sm">Presentación<Input value={form.format} onChange={(event) => setForm({ ...form, format: event.target.value })} /></label>
      <FieldMeta sources={row.payload.fieldSources} field="format" />
      {row.payload.channel ? <p className="text-sm text-muted-foreground">Canal de origen: {row.payload.channel}. No forma parte de la presentación.</p> : null}
      <label className="block text-sm">Categoría
        <select className="mt-1 w-full rounded-md border px-2 py-2" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value, subcategory: '', family: '' })}>
          <option value="">Sin categoría</option>
          {listCommercialCategories().map((category) => <option key={category.slug} value={category.name}>{category.name}</option>)}
        </select>
      </label>
      <FieldMeta sources={row.payload.fieldSources} field="category" />
      <label className="block text-sm">Subcategoría
        <select className="mt-1 w-full rounded-md border px-2 py-2" value={form.subcategory} onChange={(event) => setForm({ ...form, subcategory: event.target.value, family: '' })} disabled={!categorySlug}>
          <option value="">Sin subcategoría</option>
          {subcategoryOptions.map((item) => <option key={item.slug} value={item.name}>{item.name}</option>)}
          {form.subcategory && !subcategoryOptions.some((item) => item.name === form.subcategory) ? <option value={form.subcategory}>{form.subcategory}</option> : null}
        </select>
      </label>
      <FieldMeta sources={row.payload.fieldSources} field="subcategory" />
      <label className="block text-sm">Familia
        <select className="mt-1 w-full rounded-md border px-2 py-2" value={form.family} onChange={(event) => setForm({ ...form, family: event.target.value })} disabled={!form.subcategory}>
          <option value="">Sin familia</option>
          {familyOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          {form.family && !familyOptions.includes(form.family) ? <option value={form.family}>{form.family}</option> : null}
        </select>
      </label>
      {row.payload.categoryProposal || row.payload.subcategoryProposal || row.payload.familyProposal ? (
        <p className="text-sm text-muted-foreground">
          Propuesta: {[row.payload.categoryProposal, row.payload.subcategoryProposal, row.payload.familyProposal].filter(Boolean).join(' · ')}.
          Procedencia: {row.payload.categoryOrigin}.
        </p>
      ) : null}
      <label className="block text-sm">Descripción completa<Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label className="block text-sm">Para qué sirve<Textarea value={form.purposeHint} onChange={(event) => setForm({ ...form, purposeHint: event.target.value })} /></label>
      <label className="block text-sm">Modo de empleo<Textarea value={form.usageHint} onChange={(event) => setForm({ ...form, usageHint: event.target.value })} /></label>
      <label className="block text-sm">Ingredientes destacados<Textarea value={form.ingredients} onChange={(event) => setForm({ ...form, ingredients: event.target.value })} /></label>
      <TagEditor label="Sinónimos" value={form.synonyms} onChange={(synonyms) => setForm({ ...form, synonyms })} />
      <FieldMeta sources={row.payload.fieldSources} field="synonyms" />
      <TagEditor label="Términos de búsqueda" value={form.keywords} onChange={(keywords) => setForm({ ...form, keywords })} />
      <FieldMeta sources={row.payload.fieldSources} field="keywords" />
      <label className="block text-sm">PVPR recomendado<Input value={form.recommendedPrice} onChange={(event) => setForm({ ...form, recommendedPrice: event.target.value })} /></label>
      <p className="text-sm text-muted-foreground">PVPR visible: {formatSpanishPrice(form.recommendedPrice)}. El precio de venta de cada farmacia no se importa.</p>
      <p className="text-sm">Procedencia: {formatSourceLocator(row.page_label)}</p>
      <p className="text-sm">Validación: {statusLabel(row.status, row.review_action)}</p>
      <p className="text-sm">Derechos de textos: {labelRights(meta.rights)}</p>
      <p className="text-sm">Derechos de imágenes: {labelRights(meta.imageRights)}</p>
      {changes.length ? (
        <div className="space-y-1 text-sm">
          <p className="font-medium">Comparación con la información previa</p>
          {changes.map((change) => (
            <p key={change.field}>{fieldLabel(change.field)}: {change.before} → {change.after}</p>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No hay información previa en el Maestro para comparar.</p>
      )}
      <Button onClick={async () => {
        const result = await updateDocumentaryRowAction(importId, row.id, { ...form, format: normalizePresentationFormat(form.format) ?? form.format });
        if (!result.ok) onError(result.error);
        else {
          onError(null);
          await onSaved();
        }
      }}>Guardar ficha</Button>
    </div>
  );
}

function FieldMeta({
  sources,
  field,
}: {
  sources?: ReviewRow['payload']['fieldSources'];
  field: string;
}) {
  const source = sources?.[field] ?? sources?.[field === 'nameNormalized' ? 'nameOriginal' : field];
  if (!source) return null;
  const confidence = typeof source.confidence === 'number' ? ` · confianza ${Math.round(source.confidence * 100)} %` : '';
  return <p className="text-xs text-muted-foreground">{provenanceLabel(source)}{confidence}</p>;
}

function TagEditor({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const tags = splitTagList(value);
  const [draft, setDraft] = React.useState('');
  return (
    <div className="space-y-1">
      <p className="text-sm">{label}</p>
      <div className="flex flex-wrap gap-1">
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="rounded-full border px-2 py-0.5 text-xs"
            onClick={() => onChange(joinTagList(tags.filter((item) => item !== tag)))}
          >
            {tag} ×
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={`Añadir ${label.toLowerCase()}`} />
        <Button type="button" variant="outline" onClick={() => {
          if (!draft.trim()) return;
          onChange(joinTagList([...tags, draft]));
          setDraft('');
        }}>Añadir</Button>
      </div>
    </div>
  );
}

function CatalogAiAuthorizationPanel({
  importId,
  meta,
  busy,
  onBusy,
  onError,
  onNotice,
  onRefresh,
}: {
  importId: string;
  meta: ReviewImportMeta;
  busy: boolean;
  onBusy: (value: boolean) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
  onRefresh: () => Promise<void>;
}) {
  const [checked, setChecked] = React.useState(false);
  return (
    <div className="space-y-2 rounded-md border p-3">
      <h3 className="text-sm font-medium">Procesamiento con IA</h3>
      <p className="text-sm">{CATALOG_AI_DISCLOSURE}</p>
      <p className="text-sm text-muted-foreground">
        {meta.aiAuthorized
          ? `Autorizado por ${meta.aiAuthorizedName ?? 'SuperAdmin'} el ${formatWhen(meta.aiAuthorizedAt ?? null)}. Esta autorización es independiente de los derechos de uso y del presupuesto.`
          : 'Sin autorización de procesamiento con IA. Los derechos de publicación pueden seguir pendientes.'}
      </p>
      {meta.aiAuthorized ? (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            onBusy(true);
            const result = await authorizeCatalogAiProcessingAction(importId, false);
            onBusy(false);
            if (!result.ok) {
              onError(result.error);
              return;
            }
            onNotice('Autorización de procesamiento con IA retirada.');
            await onRefresh();
          }}
        >
          Retirar autorización de IA
        </Button>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
            Autorizo el procesamiento de este catálogo mediante la API de OpenAI para completar las fichas de productos
          </label>
          <Button
            disabled={busy || !checked}
            onClick={async () => {
              onBusy(true);
              const result = await authorizeCatalogAiProcessingAction(importId, true);
              onBusy(false);
              if (!result.ok) {
                onError(result.error);
                return;
              }
              onNotice('Autorización de procesamiento con IA registrada. El catálogo no se ha enviado todavía.');
              setChecked(false);
              await onRefresh();
            }}
          >
            Guardar autorización de IA
          </Button>
        </>
      )}
    </div>
  );
}

function readMeta(board: Record<string, unknown> | null): ReviewImportMeta {
  return {
    rights: String(board?.rights ?? 'unreviewed'),
    imageRights: String(board?.imageRights ?? 'unreviewed'),
    laboratory: board?.laboratory ? String(board.laboratory) : null,
    sourceName: board?.sourceName ? String(board.sourceName) : null,
    brand: board?.brand ? String(board.brand) : null,
    actorName: board?.actorName ? String(board.actorName) : null,
    createdAt: board?.createdAt ? String(board.createdAt) : null,
    confirmedAt: board?.confirmedAt ? String(board.confirmedAt) : null,
    status: String(board?.status ?? ''),
    aiAuthorized: Boolean(board?.aiAuthorized),
    aiAuthorizedName: board?.aiAuthorizedName ? String(board.aiAuthorizedName) : null,
    aiAuthorizedAt: board?.aiAuthorizedAt ? String(board.aiAuthorizedAt) : null,
  };
}

function labelRights(value: string) {
  return reuseLabel(value);
}

function scopeLabel(value: string) {
  const labels: Record<string, string> = {
    laboratory: 'Laboratorio',
    supplier: 'Proveedor',
    brand: 'Marca',
    catalog: 'Catálogo completo',
    product: 'Producto individual',
  };
  return labels[value] ?? value;
}

function formatWhen(value: string | null) {
  if (!value) return 'Fecha no informada';
  return new Date(value).toLocaleString('es-ES');
}

function compareRows(left: ReviewRow, right: ReviewRow, images: ReviewImage[], sort: { key: ReviewColumnId; dir: 'asc' | 'desc' }) {
  const value = (row: ReviewRow) => {
    if (sort.key === 'status') return statusLabel(row.status, row.review_action);
    if (sort.key === 'issues') return (row.issues ?? []).join(' ');
    if (sort.key === 'thumb') return primaryImage(row.id, images)?.file_name ?? '';
    if (sort.key === 'laboratory') return row.payload.laboratory ?? '';
    return String((row.payload as Record<string, unknown>)[sort.key] ?? '');
  };
  const compared = value(left).localeCompare(value(right), 'es');
  return sort.dir === 'asc' ? compared : -compared;
}
