'use client';

import * as React from 'react';
import Link from 'next/link';

import {
  cancelCatalogImportAction,
  confirmCatalogImportAction,
  downloadCatalogReportAction,
  inspectCatalogFileAction,
  saveCatalogMappingAction,
  validateCatalogFileAction,
} from '@/app/(app)/catalogo/importar-acciones';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  IMPORT_GROUPS,
  UNIVERSAL_COLUMN_HINTS,
  UNIVERSAL_PROVIDER_TYPES,
  UNIVERSAL_REUSE_RIGHTS,
  providerLabel,
  reuseLabel,
  sharedMasterAllowed,
  type ColumnMapping,
  type UniversalDecision,
  type UniversalProviderType,
  type UniversalReuseRights,
  type UniversalSummary,
} from '@/lib/catalog/universal-import';

type SheetInfo = {
  name: string;
  headers: string[];
  rowCount: number;
  mapping: ColumnMapping;
};

type SavedMapping = {
  providerName: string;
  providerType: string;
  mapping: ColumnMapping;
};

const STEPS = [
  'Archivo',
  'Hoja',
  'Fuente',
  'Mapeo',
  'Previsualización y confirmación',
  'Resultado',
];

const DECISION_LABEL: Record<string, string> = {
  new: 'Nueva',
  declared_parapharmacy: 'Declarada como parafarmacia',
  existing_cima: 'Medicamento CIMA',
  existing_accessory: 'Efecto o accesorio',
  exact: 'Coincidencia exacta',
  name_review: 'Nombre pendiente',
  conflict: 'Conflicto',
  duplicate: 'Duplicada',
  rejected: 'Rechazada',
};

export function CatalogImportWizard({ active }: { active: boolean }) {
  const [step, setStep] = React.useState(0);
  const [file, setFile] = React.useState<File | null>(null);
  const [sheets, setSheets] = React.useState<SheetInfo[]>([]);
  const [sheetName, setSheetName] = React.useState('');
  const [saved, setSaved] = React.useState<SavedMapping[]>([]);
  const [sourceName, setSourceName] = React.useState('');
  const [providerType, setProviderType] = React.useState<UniversalProviderType>('pharmacy');
  const [catalogOn, setCatalogOn] = React.useState('');
  const [origin, setOrigin] = React.useState('');
  const [rights, setRights] = React.useState<UniversalReuseRights>('unreviewed');
  const [restrictions, setRestrictions] = React.useState('');
  const [mapping, setMapping] = React.useState<ColumnMapping>({});
  const [importId, setImportId] = React.useState('');
  const [summary, setSummary] = React.useState<UniversalSummary | null>(null);
  const [sample, setSample] = React.useState<UniversalDecision[]>([]);
  const [groups, setGroups] = React.useState<string[]>([]);
  const [rowChoice, setRowChoice] = React.useState<Record<number, 'group' | 'approve' | 'reject'>>({});
  const [result, setResult] = React.useState<Record<string, unknown> | null>(null);
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const sheet = sheets.find((item) => item.name === sheetName) ?? sheets[0];

  async function inspect(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setMessage('');
    const body = new FormData();
    body.set('archivo', file);
    const response = await inspectCatalogFileAction(body);
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    setSheets(response.sheets);
    setSaved(response.mappings);
    const first = response.sheets[0];
    setSheetName(first?.name ?? '');
    setMapping(first?.mapping ?? {});
    setStep(1);
  }

  function chooseSheet(name: string) {
    setSheetName(name);
    const next = sheets.find((item) => item.name === name);
    if (next) setMapping(next.mapping);
  }

  async function saveMapping() {
    setBusy(true);
    setMessage('');
    const response = await saveCatalogMappingAction({ providerName: sourceName, providerType, mapping });
    setBusy(false);
    setMessage(response.ok ? 'Mapeo guardado para este proveedor.' : response.error);
  }

  function applySavedMapping(value: string) {
    const found = saved.find((item) => `${item.providerType}:${item.providerName}` === value);
    if (!found || !sheet) return;
    const next: ColumnMapping = {};
    for (const hint of UNIVERSAL_COLUMN_HINTS) {
      const index = found.mapping[hint.field];
      next[hint.field] = typeof index === 'number' && index < sheet.headers.length ? index : null;
    }
    setMapping(next);
  }

  async function validate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !sheet) return;
    setBusy(true);
    setMessage('');
    const body = new FormData();
    body.set('archivo', file);
    body.set('hoja', sheet.name);
    body.set('fuente', sourceName);
    body.set('tipo', providerType);
    body.set('fecha', catalogOn);
    body.set('procedencia', origin);
    body.set('derechos', rights);
    body.set('restricciones', restrictions);
    body.set('mapeo', JSON.stringify(mapping));
    const response = await validateCatalogFileAction(body);
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    setImportId(response.id);
    setSummary(response.summary);
    setSample(response.sample);
    setGroups([]);
    setRowChoice({});
    setStep(4);
  }

  async function confirm() {
    setBusy(true);
    setMessage('');
    const approvedRows = Object.entries(rowChoice).filter(([, choice]) => choice === 'approve').map(([row]) => Number(row));
    const rejectedRows = Object.entries(rowChoice).filter(([, choice]) => choice === 'reject').map(([row]) => Number(row));
    const response = await confirmCatalogImportAction({ importId, groups, approvedRows, rejectedRows });
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    setResult(response.result);
    setStep(5);
  }

  async function cancel() {
    setBusy(true);
    setMessage('');
    const response = await cancelCatalogImportAction(importId);
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    setResult({ cancelled: true, import_id: importId });
    setStep(5);
  }

  async function download() {
    const response = await downloadCatalogReportAction(importId);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    const blob = new Blob([response.csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `validacion-catalogo-${importId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!active) return null;
  const headers = sheet?.headers ?? [];

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Importar catálogo</h2>
          <p className="text-sm text-muted-foreground">
            El archivo no entra en el maestro compartido hasta la confirmación. Precio y stock no se comparten entre farmacias.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/catalogo?seccion=sincronizacion">Cerrar</Link>
        </Button>
      </div>
      <ol className="flex flex-wrap gap-2 text-sm">
        {STEPS.map((label, index) => (
          <li key={label} className={index === step ? 'font-medium text-foreground' : 'text-muted-foreground'}>
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      {message ? <p className="text-sm">{message}</p> : null}

      {step === 0 ? (
        <form className="space-y-3" onSubmit={inspect}>
          <label className="block space-y-1 text-sm">
            <span>Archivo XLSX o CSV</span>
            <Input
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              required
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <Button type="submit" disabled={busy || !file}>Leer archivo</Button>
        </form>
      ) : null}

      {step === 1 && sheet ? (
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); setStep(2); }}>
          <label className="space-y-1 text-sm">
            <span>Hoja</span>
            <select className="w-full rounded-md border border-input bg-background px-3 py-2" value={sheet.name} onChange={(event) => chooseSheet(event.target.value)}>
              {sheets.map((item) => (
                <option key={item.name} value={item.name}>{item.name} ({item.rowCount} registros, {item.headers.length} columnas)</option>
              ))}
            </select>
          </label>
          <p className="text-sm text-muted-foreground md:col-span-2">
            Columnas: {sheet.headers.filter(Boolean).join(', ') || 'sin encabezados'}.
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setStep(0)}>Atrás</Button>
            <Button type="submit">Continuar</Button>
          </div>
        </form>
      ) : null}

      {step === 2 ? (
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); setStep(3); }}>
          <label className="space-y-1 text-sm">
            <span>Nombre de la fuente</span>
            <Input value={sourceName} required onChange={(event) => setSourceName(event.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            <span>Tipo de proveedor</span>
            <select className="w-full rounded-md border border-input bg-background px-3 py-2" value={providerType} onChange={(event) => setProviderType(event.target.value as UniversalProviderType)}>
              {UNIVERSAL_PROVIDER_TYPES.map((type) => <option key={type} value={type}>{providerLabel(type)}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Fecha del catálogo</span>
            <Input type="date" value={catalogOn} onChange={(event) => setCatalogOn(event.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            <span>Procedencia</span>
            <Input value={origin} onChange={(event) => setOrigin(event.target.value)} />
          </label>
          <label className="space-y-1 text-sm md:col-span-2">
            <span>Derechos de reutilización</span>
            <select className="w-full rounded-md border border-input bg-background px-3 py-2" value={rights} onChange={(event) => setRights(event.target.value as UniversalReuseRights)}>
              {UNIVERSAL_REUSE_RIGHTS.map((right) => <option key={right} value={right}>{reuseLabel(right)}</option>)}
            </select>
          </label>
          <p className="text-sm text-muted-foreground md:col-span-2">
            {sharedMasterAllowed(rights)
              ? 'Con esta cesión, las filas aprobadas pueden entrar al maestro compartido, sin publicarse.'
              : 'Disponer del archivo no autoriza su uso en todas las farmacias. La confirmación las dejará en el área de revisión.'}
          </p>
          <label className="space-y-1 text-sm md:col-span-2">
            <span>Restricciones aplicables</span>
            <textarea className="min-h-20 w-full rounded-md border border-input bg-background px-3 py-2" value={restrictions} onChange={(event) => setRestrictions(event.target.value)} />
          </label>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => setStep(1)}>Atrás</Button>
            <Button type="submit">Continuar</Button>
          </div>
        </form>
      ) : null}

      {step === 3 && sheet ? (
        <form className="space-y-3" onSubmit={validate}>
          {saved.length > 0 ? (
            <label className="block space-y-1 text-sm">
              <span>Mapeo guardado</span>
              <select className="w-full rounded-md border border-input bg-background px-3 py-2" defaultValue="" onChange={(event) => applySavedMapping(event.target.value)}>
                <option value="">Propuesta automática</option>
                {saved.map((item) => (
                  <option key={`${item.providerType}:${item.providerName}`} value={`${item.providerType}:${item.providerName}`}>
                    {item.providerName} · {providerLabel(item.providerType as UniversalProviderType)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="grid gap-3 md:grid-cols-2">
            {UNIVERSAL_COLUMN_HINTS.map((hint) => (
              <label key={hint.field} className="space-y-1 text-sm">
                <span>{hint.label}{hint.required ? ' *' : ''}</span>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2"
                  value={mapping[hint.field] ?? ''}
                  onChange={(event) => setMapping((current) => ({
                    ...current,
                    [hint.field]: event.target.value === '' ? null : Number(event.target.value),
                  }))}
                >
                  <option value="">No usar</option>
                  {headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={index}>{header || `Columna ${index + 1}`}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Familia y subfamilia se guardan como etiquetas de la fuente. No se convierten en categorías de FarmaFácil. Precio y stock no pasan al maestro.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setStep(2)}>Atrás</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={saveMapping}>Guardar mapeo</Button>
            <Button type="submit" disabled={busy}>Validar</Button>
          </div>
        </form>
      ) : null}

      {step === 4 && summary ? (
        <div className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Filas" value={summary.rows} />
            <Metric label="Existentes" value={summary.existing} />
            <Metric label="Nuevas" value={summary.newRefs} />
            <Metric label="Actualizables" value={summary.updateable} />
            <Metric label="Duplicadas" value={summary.duplicates} />
            <Metric label="Conflictos" value={summary.conflicts} />
            <Metric label="Rechazadas" value={summary.rejected} />
            <Metric label="Medicamentos" value={summary.medicines} />
            <Metric label="Efectos y accesorios" value={summary.accessories} />
            <Metric label="Parafarmacia declarada" value={summary.declaredParapharmacy} />
            <Metric label="Pendientes de clasificación" value={summary.pendingClassification} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={download}>Descargar informe</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="px-2 py-1">Fila</th>
                  <th className="px-2 py-1">Decisión</th>
                  <th className="px-2 py-1">Nombre</th>
                  <th className="px-2 py-1">CN</th>
                  <th className="px-2 py-1">EAN</th>
                  <th className="px-2 py-1">Esta fila</th>
                </tr>
              </thead>
              <tbody>
                {sample.map((row) => (
                  <tr key={row.rowIndex} className="border-t border-border">
                    <td className="px-2 py-1">{row.rowIndex}</td>
                    <td className="px-2 py-1">{DECISION_LABEL[row.decision] ?? row.decision}</td>
                    <td className="px-2 py-1">{row.payload.name || 'Sin nombre'}</td>
                    <td className="px-2 py-1">{row.payload.cn ?? ''}</td>
                    <td className="px-2 py-1">{row.payload.ean ?? ''}</td>
                    <td className="px-2 py-1">
                      <select
                        className="rounded-md border border-input bg-background px-2 py-1"
                        value={rowChoice[row.rowIndex] ?? 'group'}
                        onChange={(event) => setRowChoice((current) => ({
                          ...current,
                          [row.rowIndex]: event.target.value as 'group' | 'approve' | 'reject',
                        }))}
                      >
                        <option value="group">Según el grupo</option>
                        <option value="approve">Aprobar</option>
                        <option value="reject">Rechazar</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <fieldset className="space-y-2 text-sm">
            <legend className="font-medium">Grupos</legend>
            {IMPORT_GROUPS.map((group) => (
              <label key={group.key} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={groups.includes(group.key)}
                  onChange={(event) => setGroups((current) => (
                    event.target.checked ? [...current, group.key] : current.filter((item) => item !== group.key)
                  ))}
                />
                <span><strong>{group.label}.</strong> {group.effect}</span>
              </label>
            ))}
            <p className="text-muted-foreground">Los conflictos y las coincidencias solo por nombre no se fusionan ni se dan de alta.</p>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setStep(3)}>Atrás</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancelar sin confirmar</Button>
            <Button type="button" disabled={busy} onClick={confirm}>Confirmar importación</Button>
          </div>
        </div>
      ) : null}

      {step === 5 && result ? (
        <div className="space-y-2 text-sm">
          {result.cancelled ? (
            <p>Importación cancelada. No se ha modificado el maestro. Identificador {String(result.import_id)}.</p>
          ) : (
            <>
              <p>Identificador {String(result.import_id)}.</p>
              <p>Fecha: {String(result.confirmed_at ?? '')}. Autor: {String(result.actor_name ?? '')}.</p>
              <p>Procesados {String(result.processed ?? 0)}. Altas {String(result.created ?? 0)}. Actualizaciones {String(result.updated ?? 0)}. Vinculaciones {String(result.linked ?? 0)}.</p>
              <p>Rechazos {String(result.rejected ?? 0)}. Errores {String(result.errors ?? 0)}. Conflictos pendientes {String(result.conflicts ?? 0)}. En revisión {String(result.held ?? 0)}. Sin seleccionar {String(result.skipped ?? 0)}.</p>
            </>
          )}
          <Button asChild variant="outline">
            <Link href="/catalogo?seccion=sincronizacion">Volver a importaciones</Link>
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border px-3 py-2">
      <div className="text-muted-foreground">{label}</div>
      <div className="text-right text-base font-medium tabular-nums">{value.toLocaleString('es-ES')}</div>
    </div>
  );
}
