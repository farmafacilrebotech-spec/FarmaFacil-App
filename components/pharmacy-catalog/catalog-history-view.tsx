'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';

import {
  getCatalogImportHistoryDetailAction,
  listCatalogChangeHistoryAction,
  listCatalogHistoryActorsAction,
  previewCatalogImportRevertAction,
  revertCatalogImportJobAction,
} from '@/app/f/[pharmacyId]/catalogo/actions';
import {
  CATALOG_HISTORY_CHANGE_TYPES,
  CATALOG_HISTORY_ORIGINS,
  CATALOG_HISTORY_LEGACY_IMPORT_COUNTERS,
  CATALOG_HISTORY_LEGACY_IMPORT_LIST,
  CATALOG_HISTORY_UNAVAILABLE,
  catalogHistoryActorLine,
  catalogHistoryFieldLabel,
  catalogHistoryImportActionLabel,
  catalogHistoryImportCounterValue,
  catalogHistoryImportUsesLegacyCounters,
  catalogHistoryImportResultLabel,
  catalogHistoryImportStatusLabel,
  catalogHistoryPrimaryChange,
  catalogHistoryProductCodes,
  formatCatalogHistoryDateTime,
  formatCatalogHistoryFieldValue,
  type CatalogHistoryListItem,
  type CatalogHistoryTab,
} from '@/lib/pharmacies/catalog-history';
import {
  catalogHistoryBackHref,
  type CatalogHistorySurface,
} from '@/lib/pharmacies/catalog-history-paths';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const PAGE_SIZE = 25;
const DETAIL_PAGE_SIZE = 25;

function operationBadgeClass(operation: string): string {
  if (operation === 'create') return 'border-transparent bg-[#1ABBB3]/15 text-[#0B0B0B]';
  if (operation === 'archive') return 'border-transparent bg-[#C5CCD3]/50 text-[#0B0B0B]';
  if (operation === 'restore') return 'border-transparent bg-emerald-50 text-emerald-800';
  if (operation === 'import') return 'border-transparent bg-[#1ABBB3] text-white';
  if (operation === 'revert') return 'border-transparent bg-amber-50 text-amber-900';
  return 'border-[#C5CCD3] bg-white text-[#0B0B0B]';
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return Boolean(
    target instanceof HTMLElement &&
      target.closest('button, a, input, select, textarea, [role="combobox"]')
  );
}

export function CatalogHistoryView({
  pharmacyId,
  surface = 'tenant',
  initialTab = 'all',
  returnQuery = '',
  initialJobId,
}: {
  pharmacyId: string;
  surface?: CatalogHistorySurface;
  initialTab?: CatalogHistoryTab;
  returnQuery?: string;
  initialJobId?: string;
}) {
  const [tab, setTab] = React.useState<CatalogHistoryTab>(initialTab);
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [actorId, setActorId] = React.useState('all');
  const [productQuery, setProductQuery] = React.useState('');
  const [codeQuery, setCodeQuery] = React.useState('');
  const [changeType, setChangeType] = React.useState('all');
  const [origin, setOrigin] = React.useState('all');
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [items, setItems] = React.useState<CatalogHistoryListItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [actors, setActors] = React.useState<Array<{ id: string; name: string }>>(
    []
  );
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [detailPage, setDetailPage] = React.useState(1);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<Awaited<
    ReturnType<typeof getCatalogImportHistoryDetailAction>
  > | null>(null);
  const [revertOpen, setRevertOpen] = React.useState(false);
  const [revertJobId, setRevertJobId] = React.useState<string | null>(null);
  const [revertPreview, setRevertPreview] = React.useState<{
    sourceFilename: string | null;
    affected: Array<{ name: string }>;
    excluded: Array<{ name: string; reason: string }>;
  } | null>(null);
  const [revertBusy, setRevertBusy] = React.useState(false);

  const backHref = catalogHistoryBackHref(pharmacyId, surface, returnQuery);

  const advancedCount = [
    actorId !== 'all',
    Boolean(codeQuery.trim()),
    changeType !== 'all',
    origin !== 'all',
  ].filter(Boolean).length;
  const activeFilterCount =
    advancedCount +
    [Boolean(from), Boolean(to), Boolean(productQuery.trim())].filter(Boolean)
      .length;

  const load = React.useCallback(async () => {
    setLoading(true);
    const result = await listCatalogChangeHistoryAction(pharmacyId, {
      tab,
      from: from || undefined,
      to: to || undefined,
      actorId: actorId === 'all' ? undefined : actorId,
      productQuery: productQuery.trim() || undefined,
      codeQuery: codeQuery.trim() || undefined,
      changeType: changeType === 'all' ? undefined : changeType,
      origin: origin === 'all' ? undefined : origin,
      page,
      pageSize: PAGE_SIZE,
    });
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      setItems([]);
      setTotal(0);
      return;
    }
    setError(null);
    setItems(result.items);
    setTotal(result.total);
  }, [
    pharmacyId,
    tab,
    from,
    to,
    actorId,
    productQuery,
    codeQuery,
    changeType,
    origin,
    page,
  ]);

  React.useEffect(() => {
    void load();
  }, [load]);

  React.useEffect(() => {
    void listCatalogHistoryActorsAction(pharmacyId).then((res) => {
      if (res.ok) setActors(res.actors);
    });
  }, [pharmacyId]);

  React.useEffect(() => {
    if (!initialJobId || expandedId) return;
    const match = items.find(
      (item) => item.rowKind === 'import' && item.importJobId === initialJobId
    );
    if (match) {
      setExpandedId(match.rowId);
      setDetailPage(1);
    }
  }, [initialJobId, items, expandedId]);

  const expandedItem = items.find((item) => item.rowId === expandedId) ?? null;
  const expandedJobId =
    expandedItem &&
    (expandedItem.rowKind === 'import' || expandedItem.rowKind === 'revert')
      ? expandedItem.importJobId
      : null;

  React.useEffect(() => {
    if (!expandedJobId) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    setDetailLoading(true);
    void getCatalogImportHistoryDetailAction(
      pharmacyId,
      expandedJobId,
      detailPage
    ).then((res) => {
      setDetailLoading(false);
      setDetail(res);
      setDetailError(res.ok ? null : res.error);
    });
  }, [pharmacyId, expandedJobId, detailPage]);

  function clearFilters() {
    setFrom('');
    setTo('');
    setActorId('all');
    setProductQuery('');
    setCodeQuery('');
    setChangeType('all');
    setOrigin('all');
    setPage(1);
  }

  function toggleExpanded(item: CatalogHistoryListItem) {
    setExpandedId((current) => (current === item.rowId ? null : item.rowId));
    setDetailPage(1);
  }

  async function openRevert(jobId: string) {
    setRevertBusy(true);
    const preview = await previewCatalogImportRevertAction(pharmacyId, jobId);
    setRevertBusy(false);
    if (!preview.ok) {
      toast.error(preview.error);
      return;
    }
    setRevertJobId(jobId);
    setRevertPreview(preview);
    setRevertOpen(true);
  }

  async function confirmRevert() {
    if (!revertJobId) return;
    setRevertBusy(true);
    const res = await revertCatalogImportJobAction(pharmacyId, revertJobId);
    setRevertBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      `Reversión registrada: ${res.deactivated} productos archivados y ${res.keptActiveModified} conservados.`
    );
    setRevertOpen(false);
    setRevertJobId(null);
    void load();
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const columnCount = tab === 'imports' ? 10 : 7;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm" className="gap-1.5">
          <Link href={backHref}>
            <ArrowLeft className="h-4 w-4" />
            Volver al catálogo
          </Link>
        </Button>
      </div>

      <PageHeader
        title="Historial de cambios"
        description="Consulta las modificaciones realizadas en el catálogo de tu farmacia."
      />

      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as CatalogHistoryTab);
          setPage(1);
          setExpandedId(null);
        }}
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-[#F7F9FA]">
          <TabsTrigger value="all">Todos los cambios</TabsTrigger>
          <TabsTrigger value="individual">Cambios individuales</TabsTrigger>
          <TabsTrigger value="imports">Importaciones</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="rounded-xl border border-[#C5CCD3]/70 bg-white p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="hist-product">Búsqueda</Label>
            <Input
              id="hist-product"
              value={productQuery}
              placeholder="Nombre de producto o archivo"
              onChange={(e) => {
                setProductQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:w-[22rem]">
            <div className="space-y-1.5">
              <Label htmlFor="hist-from">Fecha desde</Label>
              <Input
                id="hist-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hist-to">Fecha hasta</Label>
              <Input
                id="hist-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((open) => !open)}
            >
              Filtros avanzados
              {advancedCount > 0 ? ` (${advancedCount})` : ''}
            </Button>
            <Button type="button" variant="outline" onClick={clearFilters}>
              Limpiar filtros
            </Button>
            {activeFilterCount > 0 ? (
              <span className="text-sm text-muted-foreground">
                {activeFilterCount === 1
                  ? '1 filtro activo'
                  : `${activeFilterCount} filtros activos`}
              </span>
            ) : null}
          </div>
        </div>

        {advancedOpen ? (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#C5CCD3]/70 pt-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Usuario responsable</Label>
              <Select
                value={actorId}
                onValueChange={(value) => {
                  setActorId(value);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Usuario responsable">
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {actors.map((actor) => (
                    <SelectItem key={actor.id} value={actor.id}>
                      {actor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hist-code">SKU / CN / EAN</Label>
              <Input
                id="hist-code"
                value={codeQuery}
                onChange={(e) => {
                  setCodeQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Tipo de modificación</Label>
              <Select
                value={changeType}
                onValueChange={(value) => {
                  setChangeType(value);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Tipo de modificación">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {CATALOG_HISTORY_CHANGE_TYPES.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Origen</Label>
              <Select
                value={origin}
                onValueChange={(value) => {
                  setOrigin(value);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Origen">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {CATALOG_HISTORY_ORIGINS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Cargando historial…</p>
      ) : null}

      {!loading && !error && items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#C5CCD3] bg-[#F7F9FA] px-4 py-10 text-center text-sm text-muted-foreground">
          No hay cambios que coincidan con estos filtros.
        </div>
      ) : null}

      {tab === 'imports' &&
      items.some(
        (item) =>
          item.rowKind === 'import' &&
          catalogHistoryImportUsesLegacyCounters(item.importSummary)
      ) ? (
        <p className="text-sm text-muted-foreground">
          {CATALOG_HISTORY_LEGACY_IMPORT_LIST}
        </p>
      ) : null}

      {!loading && items.length > 0 ? (
        <div className="rounded-xl border border-[#C5CCD3]/70 bg-white">
          <Table className="w-full table-fixed">
            <TableHeader>
              {tab === 'imports' ? (
                <TableRow>
                  <TableHead className="w-12 px-2">
                    <span className="sr-only">Desplegar</span>
                  </TableHead>
                  <TableHead className="px-2">Fecha y hora</TableHead>
                  <TableHead className="px-2">Usuario</TableHead>
                  <TableHead className="px-2">Archivo</TableHead>
                  <TableHead className="w-16 px-2">Nuevos</TableHead>
                  <TableHead className="w-24 px-2">Actualizados</TableHead>
                  <TableHead className="w-24 px-2">Sin cambios</TableHead>
                  <TableHead className="w-20 px-2">Omitidos</TableHead>
                  <TableHead className="px-2">Estado</TableHead>
                  <TableHead className="w-28 px-2">Acciones</TableHead>
                </TableRow>
              ) : (
                <TableRow>
                  <TableHead className="w-12 px-2">
                    <span className="sr-only">Desplegar</span>
                  </TableHead>
                  <TableHead className="px-2">Fecha y hora</TableHead>
                  <TableHead className="px-2">Usuario</TableHead>
                  <TableHead className="px-2">Producto</TableHead>
                  <TableHead className="px-2">Modificación</TableHead>
                  <TableHead className="px-2">Antes</TableHead>
                  <TableHead className="px-2">Después</TableHead>
                </TableRow>
              )}
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const change = catalogHistoryPrimaryChange(item);
                const expanded = expandedId === item.rowId;
                const importLike =
                  item.rowKind === 'import' || item.rowKind === 'revert';
                return (
                  <React.Fragment key={`${item.rowKind}-${item.rowId}`}>
                    <TableRow
                      className="cursor-pointer"
                      tabIndex={0}
                      aria-expanded={expanded}
                      onClick={(event) => {
                        if (isInteractiveTarget(event.target)) return;
                        toggleExpanded(item);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        if (isInteractiveTarget(event.target)) return;
                        event.preventDefault();
                        toggleExpanded(item);
                      }}
                    >
                      <TableCell className="px-2 py-2">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          aria-expanded={expanded}
                          aria-label={
                            expanded ? 'Ocultar detalle' : 'Desplegar detalle'
                          }
                          onClick={(event) => {
                            event.stopPropagation();
                            toggleExpanded(item);
                          }}
                        >
                          {expanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap px-2 py-2">
                        {formatCatalogHistoryDateTime(item.occurredAt)}
                      </TableCell>
                      <TableCell className="px-2 py-2">
                        {catalogHistoryActorLine(
                          item.actorDisplayName,
                          item.actorRoleKey
                        )}
                      </TableCell>
                      {tab === 'imports' ? (
                        <>
                          <TableCell className="truncate px-2 py-2">
                            {item.sourceFilename || item.productName}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            {item.rowKind === 'import'
                              ? catalogHistoryImportCounterValue(
                                  item.importSummary,
                                  'created'
                                )
                              : '—'}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            {item.rowKind === 'import'
                              ? catalogHistoryImportCounterValue(
                                  item.importSummary,
                                  'updated'
                                )
                              : '—'}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            {item.rowKind === 'import'
                              ? catalogHistoryImportCounterValue(
                                  item.importSummary,
                                  'unchanged'
                                )
                              : '—'}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            {item.rowKind === 'import'
                              ? catalogHistoryImportCounterValue(
                                  item.importSummary,
                                  'skipped'
                                )
                              : '—'}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            {item.rowKind === 'revert'
                              ? 'Reversión'
                              : catalogHistoryImportStatusLabel(item.importStatus)}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            {item.rowKind === 'import' &&
                            item.importJobId &&
                            (item.importStatus === 'completed' ||
                              item.importStatus === 'partially_reverted') ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={revertBusy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void openRevert(item.importJobId!);
                                }}
                              >
                                Revertir
                              </Button>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="truncate px-2 py-2">
                            {importLike
                              ? item.sourceFilename || item.productName
                              : item.productName}
                          </TableCell>
                          <TableCell className="px-2 py-2">
                            <Badge className={operationBadgeClass(item.operationType)}>
                              {change.typeLabel}
                            </Badge>
                          </TableCell>
                          <TableCell className="px-2 py-2">{change.before}</TableCell>
                          <TableCell className="px-2 py-2">
                            {importLike
                              ? item.rowKind === 'revert'
                                ? 'Reversión'
                                : catalogHistoryImportStatusLabel(item.importStatus)
                              : change.after}
                          </TableCell>
                        </>
                      )}
                    </TableRow>
                    {expanded ? (
                      <TableRow>
                        <TableCell colSpan={columnCount} className="bg-[#F7F9FA] px-3 py-3">
                          {importLike ? (
                            <ImportDetailPanel
                              item={item}
                              loading={detailLoading}
                              error={detailError}
                              detail={detail}
                              page={detailPage}
                              onPageChange={setDetailPage}
                            />
                          ) : item.fields.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              {CATALOG_HISTORY_UNAVAILABLE}
                            </p>
                          ) : (
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Campo modificado</TableHead>
                                  <TableHead>Valor anterior</TableHead>
                                  <TableHead>Valor nuevo</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {item.fields.map((field) => (
                                  <TableRow key={field.fieldKey}>
                                    <TableCell>
                                      {catalogHistoryFieldLabel(field.fieldKey)}
                                    </TableCell>
                                    <TableCell>
                                      {formatCatalogHistoryFieldValue(
                                        field.fieldKey,
                                        field.oldValue
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      {formatCatalogHistoryFieldValue(
                                        field.fieldKey,
                                        field.newValue
                                      )}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          )}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {total === 1 ? '1 registro' : `${total} registros`}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <span className="self-center text-sm">
            Página {page} de {pageCount}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= pageCount || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Siguiente
          </Button>
        </div>
      </div>

      <Dialog open={revertOpen} onOpenChange={setRevertOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Confirmar reversión</DialogTitle>
          </DialogHeader>
          {revertPreview ? (
            <div className="space-y-3 text-sm">
              <p>
                Se archivarán únicamente las altas de{' '}
                {revertPreview.sourceFilename || 'esta importación'} que no se
                hayan editado después.
              </p>
              <div>
                <p className="font-medium">
                  Productos afectados ({revertPreview.affected.length})
                </p>
                {revertPreview.affected.length === 0 ? (
                  <p className="text-muted-foreground">Ninguno</p>
                ) : (
                  <ul className="mt-1 max-h-32 list-disc overflow-auto pl-5">
                    {revertPreview.affected.map((item) => (
                      <li key={item.name}>{item.name}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <p className="font-medium">
                  Productos excluidos ({revertPreview.excluded.length})
                </p>
                {revertPreview.excluded.length === 0 ? (
                  <p className="text-muted-foreground">Ninguno</p>
                ) : (
                  <ul className="mt-1 max-h-32 list-disc overflow-auto pl-5">
                    {revertPreview.excluded.map((item) => (
                      <li key={`${item.name}-${item.reason}`}>
                        {item.name}: {item.reason}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevertOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={revertBusy}
              onClick={() => void confirmRevert()}
            >
              Confirmar reversión
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ImportDetailPanel({
  item,
  loading,
  error,
  detail,
  page,
  onPageChange,
}: {
  item: CatalogHistoryListItem;
  loading: boolean;
  error: string | null;
  detail: Awaited<ReturnType<typeof getCatalogImportHistoryDetailAction>> | null;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const detailPageCount = Math.max(
    1,
    Math.ceil((detail && detail.ok ? detail.total : 0) / DETAIL_PAGE_SIZE)
  );

  return (
    <div className="space-y-3">
      {item.rowKind === 'revert' ? (
        <p className="text-sm">
          Reversión de la importación{' '}
          {item.sourceFilename || CATALOG_HISTORY_UNAVAILABLE}.
        </p>
      ) : null}
      {item.rowKind === 'import' &&
      catalogHistoryImportUsesLegacyCounters(item.importSummary) ? (
        <p className="text-sm text-muted-foreground">
          {CATALOG_HISTORY_LEGACY_IMPORT_COUNTERS}
        </p>
      ) : null}
      {item.rowKind === 'import' && detail && detail.ok ? (
        <p className="text-sm text-muted-foreground">
          Nuevos:{' '}
          {catalogHistoryImportCounterValue(detail.job.summary, 'created')} ·
          Actualizados:{' '}
          {catalogHistoryImportCounterValue(detail.job.summary, 'updated')} · Sin
          cambios:{' '}
          {catalogHistoryImportCounterValue(detail.job.summary, 'unchanged')} ·
          Omitidos:{' '}
          {catalogHistoryImportCounterValue(detail.job.summary, 'skipped')}
        </p>
      ) : null}
      {loading ? (
        <p className="text-sm text-muted-foreground">Cargando detalle…</p>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {detail && detail.ok && !detail.detailAvailable ? (
        <p className="text-sm text-muted-foreground">
          {CATALOG_HISTORY_UNAVAILABLE}
        </p>
      ) : null}
      {detail && detail.ok && detail.detailAvailable ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead>SKU / CN / EAN</TableHead>
                <TableHead>Acción realizada</TableHead>
                <TableHead>Campo modificado</TableHead>
                <TableHead>Valor anterior</TableHead>
                <TableHead>Valor nuevo</TableHead>
                <TableHead>Resultado de la operación</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {detail.items.map((row, index) => (
                <TableRow key={`${row.eventId}-${row.fieldKey ?? 'none'}-${index}`}>
                  <TableCell>{row.productName}</TableCell>
                  <TableCell>
                    {catalogHistoryProductCodes({
                      sku: row.productSku,
                      ean: row.productEan,
                      nationalCode: row.productNationalCode,
                    })}
                  </TableCell>
                  <TableCell>
                    {catalogHistoryImportActionLabel(row.operationType)}
                  </TableCell>
                  <TableCell>
                    {row.fieldKey
                      ? catalogHistoryFieldLabel(row.fieldKey)
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {row.fieldKey
                      ? formatCatalogHistoryFieldValue(row.fieldKey, row.oldValue)
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {row.fieldKey
                      ? formatCatalogHistoryFieldValue(row.fieldKey, row.newValue)
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {catalogHistoryImportResultLabel(
                      row.resultKey,
                      row.skipReason
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {detail.total > DETAIL_PAGE_SIZE ? (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => onPageChange(Math.max(1, page - 1))}
              >
                Anterior
              </Button>
              <span className="self-center text-sm">
                Página {page} de {detailPageCount}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= detailPageCount}
                onClick={() => onPageChange(page + 1)}
              >
                Siguiente
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
