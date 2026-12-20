'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, History } from 'lucide-react';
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
  CATALOG_HISTORY_UNAVAILABLE,
  catalogHistoryActorLine,
  catalogHistoryFieldLabel,
  catalogHistoryImportStatusLabel,
  catalogHistoryOperationLabel,
  catalogHistoryOriginLabel,
  catalogHistoryPrimaryChange,
  catalogHistoryVisibleImportCounters,
  formatCatalogHistoryDateTime,
  formatCatalogHistoryFieldValue,
  type CatalogHistoryListItem,
  type CatalogHistoryTab,
} from '@/lib/pharmacies/catalog-history';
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

function operationBadgeClass(operation: string): string {
  if (operation === 'create') return 'border-transparent bg-[#1ABBB3]/15 text-[#0B0B0B]';
  if (operation === 'archive') return 'border-transparent bg-[#C5CCD3]/50 text-[#0B0B0B]';
  if (operation === 'restore') return 'border-transparent bg-emerald-50 text-emerald-800';
  if (operation === 'import') return 'border-transparent bg-[#1ABBB3] text-white';
  if (operation === 'revert') return 'border-transparent bg-amber-50 text-amber-900';
  return 'border-[#C5CCD3] bg-white text-[#0B0B0B]';
}

export function CatalogHistoryView({
  pharmacyId,
  initialTab = 'all',
  returnQuery = '',
  initialJobId,
}: {
  pharmacyId: string;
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
  const [page, setPage] = React.useState(1);
  const [items, setItems] = React.useState<CatalogHistoryListItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [actors, setActors] = React.useState<Array<{ id: string; name: string }>>(
    []
  );
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [detailOpen, setDetailOpen] = React.useState(false);
  const [detailJobId, setDetailJobId] = React.useState<string | null>(
    initialJobId ?? null
  );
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

  const backHref = returnQuery
    ? `/f/${pharmacyId}/catalogo?${returnQuery}`
    : `/f/${pharmacyId}/catalogo`;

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
    if (!detailJobId) return;
    setDetailOpen(true);
    setDetailLoading(true);
    void getCatalogImportHistoryDetailAction(
      pharmacyId,
      detailJobId,
      detailPage
    ).then((res) => {
      setDetailLoading(false);
      setDetail(res);
      setDetailError(res.ok ? null : res.error);
    });
  }, [pharmacyId, detailJobId, detailPage]);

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

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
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
        }}
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-[#F7F9FA]">
          <TabsTrigger value="all">Todos los cambios</TabsTrigger>
          <TabsTrigger value="individual">Cambios individuales</TabsTrigger>
          <TabsTrigger value="imports">Importaciones</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#C5CCD3]/70 bg-white p-4 md:grid-cols-2 xl:grid-cols-4">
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
          <Label htmlFor="hist-product">Nombre de producto</Label>
          <Input
            id="hist-product"
            value={productQuery}
            onChange={(e) => {
              setProductQuery(e.target.value);
              setPage(1);
            }}
          />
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
        <div className="flex items-end">
          <Button type="button" variant="outline" onClick={clearFilters}>
            Limpiar filtros
          </Button>
        </div>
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

      {!loading && items.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-[#C5CCD3]/70 bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Usuario</TableHead>
                <TableHead>Producto</TableHead>
                <TableHead>Tipo de cambio</TableHead>
                <TableHead>Valor anterior</TableHead>
                <TableHead>Valor nuevo</TableHead>
                <TableHead>Origen</TableHead>
                <TableHead>Ver detalle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const change = catalogHistoryPrimaryChange(item);
                const expanded = expandedId === item.rowId;
                return (
                  <React.Fragment key={`${item.rowKind}-${item.rowId}`}>
                    <TableRow>
                      <TableCell className="whitespace-nowrap">
                        {formatCatalogHistoryDateTime(item.occurredAt)}
                      </TableCell>
                      <TableCell>
                        {catalogHistoryActorLine(
                          item.actorDisplayName,
                          item.actorRoleKey
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <p>{item.productName}</p>
                          {item.rowKind === 'import' || item.rowKind === 'revert' ? (
                            <p className="text-xs text-muted-foreground">
                              {catalogHistoryImportStatusLabel(item.importStatus)}
                            </p>
                          ) : null}
                          {item.rowKind === 'import'
                            ? catalogHistoryVisibleImportCounters(
                                item.importSummary
                              ).map((counter) => (
                                <p
                                  key={counter.key}
                                  className="text-xs text-muted-foreground"
                                >
                                  {counter.label}: {counter.value}
                                </p>
                              ))
                            : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge className={operationBadgeClass(item.operationType)}>
                          {change.typeLabel}
                        </Badge>
                      </TableCell>
                      <TableCell>{change.before}</TableCell>
                      <TableCell>{change.after}</TableCell>
                      <TableCell>
                        {catalogHistoryOriginLabel(item.origin)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (item.rowKind === 'import' && item.importJobId) {
                                setDetailPage(1);
                                setDetailJobId(item.importJobId);
                                return;
                              }
                              setExpandedId(expanded ? null : item.rowId);
                            }}
                          >
                            {item.rowKind === 'import'
                              ? 'Consultar productos afectados'
                              : 'Ver detalle'}
                          </Button>
                          {item.rowKind === 'import' &&
                          item.importJobId &&
                          (item.importStatus === 'completed' ||
                            item.importStatus === 'partially_reverted') ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={revertBusy}
                              onClick={() => void openRevert(item.importJobId!)}
                            >
                              Revertir
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                    {expanded ? (
                      <TableRow>
                        <TableCell colSpan={8} className="bg-[#F7F9FA]">
                          {item.rowKind === 'revert' ? (
                            <div className="space-y-2 text-sm">
                              <p>
                                Reversión de la importación{' '}
                                {item.sourceFilename ||
                                  CATALOG_HISTORY_UNAVAILABLE}
                                .
                              </p>
                              {item.importJobId ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setDetailPage(1);
                                    setDetailJobId(item.importJobId);
                                  }}
                                >
                                  Consultar importación original
                                </Button>
                              ) : null}
                            </div>
                          ) : item.fields.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              {CATALOG_HISTORY_UNAVAILABLE}
                            </p>
                          ) : (
                            <ul className="space-y-1 text-sm">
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

      <Dialog
        open={detailOpen}
        onOpenChange={(open) => {
          setDetailOpen(open);
          if (!open) {
            setDetailJobId(null);
            setDetail(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#1ABBB3]" />
              Detalle de importación
            </DialogTitle>
          </DialogHeader>
          {detailLoading ? (
            <p className="text-sm text-muted-foreground">Cargando detalle…</p>
          ) : null}
          {detailError ? (
            <p className="text-sm text-destructive">{detailError}</p>
          ) : null}
          {detail && detail.ok ? (
            <div className="space-y-4">
              <div className="space-y-1 text-sm">
                <p className="font-medium">
                  {detail.job.sourceFilename || 'Importación'}
                </p>
                <p className="text-muted-foreground">
                  {formatCatalogHistoryDateTime(
                    detail.job.finishedAt || detail.job.createdAt
                  )}
                  {' · '}
                  {detail.job.actorDisplayName}
                  {' · '}
                  {catalogHistoryImportStatusLabel(detail.job.status)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {catalogHistoryVisibleImportCounters(detail.job.summary).map(
                  (counter) => (
                    <Badge key={counter.key} variant="outline">
                      {counter.label}: {counter.value}
                    </Badge>
                  )
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.job.status === 'completed' ||
                detail.job.status === 'partially_reverted' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={revertBusy}
                    onClick={() => detailJobId && void openRevert(detailJobId)}
                  >
                    Revertir
                  </Button>
                ) : null}
              </div>
              {!detail.detailAvailable ? (
                <p className="text-sm text-muted-foreground">
                  Información no disponible
                </p>
              ) : (
                <ul className="space-y-3">
                  {detail.items.map((item) => (
                    <li
                      key={item.eventId}
                      className="rounded-lg border border-[#C5CCD3]/70 p-3 text-sm"
                    >
                      <p className="font-medium">{item.productName}</p>
                      <p className="text-xs text-muted-foreground">
                        {catalogHistoryOperationLabel(item.operationType)}
                      </p>
                      <ul className="mt-2 space-y-1">
                        {item.fields.map((field) => (
                          <li key={field.fieldKey}>
                            {catalogHistoryFieldLabel(field.fieldKey)}:{' '}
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
                    </li>
                  ))}
                </ul>
              )}
              {detail.detailAvailable ? (
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={detailPage <= 1}
                    onClick={() => setDetailPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={detailPage * 25 >= detail.total}
                    onClick={() => setDetailPage((p) => p + 1)}
                  >
                    Siguiente
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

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
