'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import {
  bulkUpdatePortfolioStageAction,
  updatePortfolioAccountFieldAction,
} from '@/app/(app)/cartera/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  PORTFOLIO_PRIORITIES,
  PORTFOLIO_STAGES,
  PORTFOLIO_STAGE_LABELS,
  type PortfolioAccountListItem,
  type PortfolioStage,
} from '@/lib/cartera/types';

const STORAGE_KEY = 'ff-cartera-columns-v1';

type ColumnId =
  | 'displayName'
  | 'primaryName'
  | 'primaryEmail'
  | 'primaryPhone'
  | 'province'
  | 'city'
  | 'postalCode'
  | 'address'
  | 'taxId'
  | 'stage'
  | 'priority'
  | 'ownerLabel'
  | 'lastContactOn'
  | 'nextAction'
  | 'nextActionAt'
  | 'pilotInterest'
  | 'trial30d'
  | 'surveyDone'
  | 'managementSoftware'
  | 'pharmacyLinked'
  | 'notes';

type ColumnDef = {
  id: ColumnId;
  label: string;
  defaultVisible: boolean;
  editable?: boolean;
};

const COLUMNS: ColumnDef[] = [
  { id: 'displayName', label: 'Farmacia', defaultVisible: true, editable: true },
  { id: 'primaryName', label: 'Contacto', defaultVisible: true },
  { id: 'primaryEmail', label: 'Email', defaultVisible: false },
  { id: 'primaryPhone', label: 'Teléfono', defaultVisible: false },
  { id: 'province', label: 'Provincia', defaultVisible: true, editable: true },
  { id: 'city', label: 'Localidad', defaultVisible: true, editable: true },
  { id: 'postalCode', label: 'Código postal', defaultVisible: false, editable: true },
  { id: 'address', label: 'Dirección', defaultVisible: false, editable: true },
  { id: 'taxId', label: 'CIF / NIF', defaultVisible: false, editable: true },
  { id: 'stage', label: 'Estado', defaultVisible: true, editable: true },
  { id: 'priority', label: 'Prioridad', defaultVisible: true, editable: true },
  { id: 'ownerLabel', label: 'Responsable', defaultVisible: true, editable: true },
  { id: 'lastContactOn', label: 'Último contacto', defaultVisible: true },
  { id: 'nextAction', label: 'Próxima acción', defaultVisible: true, editable: true },
  { id: 'nextActionAt', label: 'Fecha próxima acción', defaultVisible: true },
  { id: 'pilotInterest', label: 'Interés piloto', defaultVisible: true, editable: true },
  { id: 'trial30d', label: 'Prueba 30 días', defaultVisible: false, editable: true },
  { id: 'surveyDone', label: 'Encuesta', defaultVisible: false },
  { id: 'managementSoftware', label: 'Software', defaultVisible: false, editable: true },
  { id: 'pharmacyLinked', label: 'Farmacia operativa', defaultVisible: true },
  { id: 'notes', label: 'Notas', defaultVisible: false, editable: true },
];

function cellValue(row: PortfolioAccountListItem, id: ColumnId): string {
  switch (id) {
    case 'stage':
      return PORTFOLIO_STAGE_LABELS[row.stage];
    case 'surveyDone':
      return row.surveyDone ? 'Sí' : 'No';
    case 'pharmacyLinked':
      return row.pharmacyLinked ? 'Vinculada' : 'Separada';
    case 'nextActionAt':
      return row.nextActionAt ? row.nextActionAt.slice(0, 10) : '';
    case 'displayName':
      return row.displayName;
    default:
      return String(row[id] ?? '');
  }
}

export function PortfolioPharmacyTable({
  rows,
}: {
  rows: PortfolioAccountListItem[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [columnFilters, setColumnFilters] = useState<Partial<Record<ColumnId, string>>>(
    {}
  );
  const [sort, setSort] = useState<{ id: ColumnId; dir: 'asc' | 'desc' }>({
    id: 'displayName',
    dir: 'asc',
  });
  const [visible, setVisible] = useState<Record<ColumnId, boolean>>(() =>
    Object.fromEntries(COLUMNS.map((column) => [column.id, column.defaultVisible])) as Record<
      ColumnId,
      boolean
    >
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ id: string; field: ColumnId } | null>(null);
  const [draft, setDraft] = useState('');
  const [bulkStage, setBulkStage] = useState<PortfolioStage>('contacted');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<ColumnId, boolean>;
      setVisible((current) => ({ ...current, ...parsed, displayName: true }));
    } catch {
      /* ignore broken prefs */
    }
  }, []);

  const visibleColumns = COLUMNS.filter((column) => visible[column.id]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const next = rows.filter((row) => {
      if (needle) {
        const haystack = COLUMNS.map((column) => cellValue(row, column.id))
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return visibleColumns.every((column) => {
        const filter = (columnFilters[column.id] ?? '').trim().toLowerCase();
        if (!filter) return true;
        return cellValue(row, column.id).toLowerCase().includes(filter);
      });
    });
    next.sort((a, b) => {
      const left = cellValue(a, sort.id).toLowerCase();
      const right = cellValue(b, sort.id).toLowerCase();
      if (left < right) return sort.dir === 'asc' ? -1 : 1;
      if (left > right) return sort.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return next;
  }, [rows, query, columnFilters, visibleColumns, sort]);

  function persistVisible(next: Record<ColumnId, boolean>) {
    setVisible(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  async function saveEdit(accountId: string, field: ColumnId, value: string) {
    setPending(true);
    setError(null);
    const result = await updatePortfolioAccountFieldAction({
      accountId,
      field,
      value,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setEditing(null);
    router.refresh();
  }

  async function applyBulkStage() {
    setPending(true);
    setError(null);
    const result = await bulkUpdatePortfolioStageAction({
      accountIds: selected,
      stage: bulkStage,
    });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSelected([]);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar en todas las columnas"
          className="lg:max-w-sm"
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline">
              Columnas
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Columnas visibles</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {COLUMNS.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                checked={visible[column.id]}
                disabled={column.id === 'displayName'}
                onCheckedChange={(checked) =>
                  persistVisible({ ...visible, [column.id]: Boolean(checked) })
                }
              >
                {column.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              {selected.length} seleccionadas
            </span>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={bulkStage}
              onChange={(event) => setBulkStage(event.target.value as PortfolioStage)}
            >
              {PORTFOLIO_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {PORTFOLIO_STAGE_LABELS[stage]}
                </option>
              ))}
            </select>
            <Button type="button" onClick={applyBulkStage} disabled={pending}>
              Cambiar estado
            </Button>
          </div>
        ) : null}
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="max-h-[70vh] overflow-auto rounded-lg border">
        <table className="w-full min-w-[1100px] text-sm">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              <th className="w-10 px-3 py-2">
                <Checkbox
                  checked={filtered.length > 0 && selected.length === filtered.length}
                  onCheckedChange={(checked) =>
                    setSelected(checked ? filtered.map((row) => row.id) : [])
                  }
                  aria-label="Seleccionar farmacias visibles"
                />
              </th>
              {visibleColumns.map((column) => (
                <th key={column.id} className="px-3 py-2 text-left font-medium">
                  <button
                    type="button"
                    className="underline-offset-2 hover:underline"
                    onClick={() =>
                      setSort((current) =>
                        current.id === column.id
                          ? {
                              id: column.id,
                              dir: current.dir === 'asc' ? 'desc' : 'asc',
                            }
                          : { id: column.id, dir: 'asc' }
                      )
                    }
                  >
                    {column.label}
                    {sort.id === column.id ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                  <Input
                    value={columnFilters[column.id] ?? ''}
                    onChange={(event) =>
                      setColumnFilters((current) => ({
                        ...current,
                        [column.id]: event.target.value,
                      }))
                    }
                    placeholder="Filtrar"
                    className="mt-2 h-8"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td
                  className="px-3 py-8 text-muted-foreground"
                  colSpan={visibleColumns.length + 1}
                >
                  No hay farmacias que coincidan con la búsqueda.
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={row.id} className="border-t hover:bg-muted/30">
                  <td className="px-3 py-2">
                    <Checkbox
                      checked={selected.includes(row.id)}
                      onCheckedChange={(checked) =>
                        setSelected((current) =>
                          checked
                            ? [...current, row.id]
                            : current.filter((id) => id !== row.id)
                        )
                      }
                      aria-label={`Seleccionar ${row.displayName}`}
                    />
                  </td>
                  {visibleColumns.map((column) => {
                    const isEditing =
                      editing?.id === row.id && editing.field === column.id;
                    return (
                      <td key={column.id} className="px-3 py-2 align-top">
                        {column.id === 'displayName' ? (
                          <div className="flex items-center gap-2">
                            {isEditing ? (
                              <Input
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                onBlur={() => saveEdit(row.id, column.id, draft)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    void saveEdit(row.id, column.id, draft);
                                  }
                                }}
                                autoFocus
                              />
                            ) : (
                              <>
                                <Link
                                  href={`/cartera/${row.id}`}
                                  className="font-medium underline-offset-2 hover:underline"
                                >
                                  {row.displayName}
                                </Link>
                                <button
                                  type="button"
                                  className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                                  onClick={() => {
                                    setEditing({ id: row.id, field: column.id });
                                    setDraft(row.displayName);
                                  }}
                                >
                                  Editar
                                </button>
                              </>
                            )}
                          </div>
                        ) : column.id === 'stage' && isEditing ? (
                          <select
                            className="h-9 rounded-md border border-input bg-background px-2"
                            value={draft}
                            autoFocus
                            onChange={(event) => {
                              setDraft(event.target.value);
                              void saveEdit(row.id, 'stage', event.target.value);
                            }}
                          >
                            {PORTFOLIO_STAGES.map((stage) => (
                              <option key={stage} value={stage}>
                                {PORTFOLIO_STAGE_LABELS[stage]}
                              </option>
                            ))}
                          </select>
                        ) : column.id === 'priority' && isEditing ? (
                          <select
                            className="h-9 rounded-md border border-input bg-background px-2"
                            value={draft}
                            autoFocus
                            onChange={(event) => {
                              setDraft(event.target.value);
                              void saveEdit(row.id, 'priority', event.target.value);
                            }}
                          >
                            {PORTFOLIO_PRIORITIES.map((priority) => (
                              <option key={priority} value={priority}>
                                {priority}
                              </option>
                            ))}
                          </select>
                        ) : isEditing ? (
                          <Input
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            onBlur={() => saveEdit(row.id, column.id, draft)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                void saveEdit(row.id, column.id, draft);
                              }
                            }}
                            autoFocus
                          />
                        ) : column.editable ? (
                          <button
                            type="button"
                            className="w-full text-left"
                            onClick={() => {
                              setEditing({ id: row.id, field: column.id });
                              setDraft(
                                column.id === 'stage'
                                  ? row.stage
                                  : cellValue(row, column.id)
                              );
                            }}
                          >
                            {column.id === 'stage' ? (
                              <Badge variant="secondary">
                                {PORTFOLIO_STAGE_LABELS[row.stage]}
                              </Badge>
                            ) : (
                              cellValue(row, column.id) || '—'
                            )}
                          </button>
                        ) : column.id === 'stage' ? (
                          <Badge variant="secondary">
                            {PORTFOLIO_STAGE_LABELS[row.stage]}
                          </Badge>
                        ) : (
                          cellValue(row, column.id) || '—'
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
