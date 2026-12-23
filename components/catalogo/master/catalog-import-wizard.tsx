'use client';

import * as React from 'react';
import Link from 'next/link';

import {
  cancelCatalogImportAction,
  confirmCatalogImportAction,
  finishCatalogAnalysisAction,
  inspectCatalogFileAction,
  saveCatalogMappingAction,
  validateCatalogFileAction,
} from '@/app/(app)/catalogo/importar-acciones';
import {
  previewCatalogIntelligenceAction,
  runImportIntelligenceAction,
} from '@/app/(app)/catalogo/inteligencia-acciones';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatSpanishNumber } from '@/lib/catalog/master-format';
import {
  IMPORT_GROUPS,
  UNIVERSAL_COLUMN_HINTS,
  UNIVERSAL_PROVIDER_TYPES,
  REUSE_RIGHTS_UI_OPTIONS,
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
  samples: string[][];
  mapping: ColumnMapping;
};

export type ImportResume = {
  id: string;
  sourceName: string;
  providerType: UniversalProviderType;
  catalogOn: string;
  origin: string;
  rights: UniversalReuseRights;
  restrictions: string;
  summary: UniversalSummary;
  sample: UniversalDecision[];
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
  'Clasificación',
  'Resultado',
];

const DECISION_LABEL: Record<string, string> = {
  new: 'Referencia nueva candidata',
  declared_parapharmacy: 'Declarada como parafarmacia',
  existing_cima: 'Identidad validada · medicamento',
  existing_accessory: 'Identidad validada · accesorio',
  identity_pending: 'Identidad pendiente de verificar',
  identity_conflict: 'Conflicto de identidad',
  exact: 'Coincidencia de identificador',
  name_review: 'Nombre pendiente',
  conflict: 'Conflicto',
  duplicate: 'Duplicada',
  rejected: 'Rechazada',
};

export function CatalogImportWizard({
  active,
  resume = null,
}: {
  active: boolean;
  resume?: ImportResume | null;
}) {
  const [step, setStep] = React.useState(resume ? 4 : 0);
  const [file, setFile] = React.useState<File | null>(null);
  const [sheets, setSheets] = React.useState<SheetInfo[]>([]);
  const [sheetName, setSheetName] = React.useState('');
  const [saved, setSaved] = React.useState<SavedMapping[]>([]);
  const [sourceName, setSourceName] = React.useState(resume?.sourceName ?? '');
  const [providerType, setProviderType] = React.useState<UniversalProviderType>(resume?.providerType ?? 'pharmacy');
  const [catalogOn, setCatalogOn] = React.useState(resume?.catalogOn ?? '');
  const [origin, setOrigin] = React.useState(resume?.origin ?? '');
  const [rights, setRights] = React.useState<UniversalReuseRights>(resume?.rights ?? 'unreviewed');
  const [restrictions, setRestrictions] = React.useState(resume?.restrictions ?? '');
  const [mapping, setMapping] = React.useState<ColumnMapping>({});
  const [importId, setImportId] = React.useState(resume?.id ?? '');
  const [summary, setSummary] = React.useState<UniversalSummary | null>(resume?.summary ?? null);
  const [sample, setSample] = React.useState<UniversalDecision[]>(resume?.sample ?? []);
  const [groups, setGroups] = React.useState<string[]>([]);
  const [rowChoice, setRowChoice] = React.useState<Record<number, 'group' | 'approve' | 'reject'>>({});
  const [result, setResult] = React.useState<Record<string, unknown> | null>(null);
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [budget, setBudget] = React.useState('100');
  const [classification, setClassification] = React.useState<{
    blocked: boolean;
    reason: string;
    total: number;
    known: number;
    rule: number;
    needsModel: number;
    conflict: number;
    pending: number;
    estimatedCents: number;
  } | null>(null);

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
    setStep(6);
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
    setStep(6);
  }

  async function finish() {
    setBusy(true);
    setMessage('');
    const response = await finishCatalogAnalysisAction(importId);
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    setResult({ finished: true, import_id: importId });
    setStep(6);
  }

  async function openClassification() {
    setBusy(true);
    setMessage('');
    const response = await previewCatalogIntelligenceAction(importId);
    setBusy(false);
    if (!response.ok) {
      setMessage(response.error);
      return;
    }
    setClassification(response.summary);
    setStep(5);
  }

  async function runClassification() {
    setBusy(true);
    setMessage('');
    const response = await runImportIntelligenceAction(importId, Number(budget));
    setBusy(false);
    if (!response.ok) {
      setMessage(`${response.error} Importación ${response.importId ?? importId}.`);
      return;
    }
    setMessage(`Trabajo simulado ${response.jobId} registrado. La importación ${importId} sigue disponible.`);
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
      <ol className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6" aria-label="Pasos del importador">
        {STEPS.map((label, index) => {
          const current = index === step;
          const done = index < step;
          return (
            <li
              key={label}
              aria-current={current ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-md border px-2 py-2 text-sm ${current ? 'border-primary bg-primary/5 font-medium' : 'border-border text-muted-foreground'}`}
            >
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs ${done || current ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                {done ? '✓' : index + 1}
              </span>
              <span>{label}</span>
            </li>
          );
        })}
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
            <Input value={catalogOn} placeholder="AAAA-MM o AAAA-MM-DD" onChange={(event) => setCatalogOn(event.target.value)} />
            <span className="text-muted-foreground">Mes y año, por ejemplo 2018-02. No hace falta inventar un día.</span>
          </label>
          <label className="space-y-1 text-sm">
            <span>Procedencia</span>
            <Input value={origin} onChange={(event) => setOrigin(event.target.value)} />
          </label>
          <label className="space-y-1 text-sm md:col-span-2">
            <span>Derechos de reutilización</span>
            <select className="w-full rounded-md border border-input bg-background px-3 py-2" value={rights} onChange={(event) => setRights(event.target.value as UniversalReuseRights)}>
              {REUSE_RIGHTS_UI_OPTIONS.map((right) => <option key={right} value={right}>{reuseLabel(right)}</option>)}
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
                  onChange={(event) => setMapping((current: ColumnMapping) => ({
                    ...current,
                    [hint.field]: event.target.value === '' ? null : Number(event.target.value),
                  }))}
                >
                  <option value="">No usar</option>
                  {headers.map((header, index) => (
                    <option key={`${header}-${index}`} value={index}>{header || `Columna ${index + 1}`}</option>
                  ))}
                </select>
                <span className="block text-muted-foreground">
                  {mapping[hint.field] == null
                    ? 'Elige una columna para ver cinco valores.'
                    : (sheet.samples ?? []).slice(0, 5).map((sampleRow) => sampleRow[mapping[hint.field] ?? 0] || '—').join(' · ')}
                </span>
              </label>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            El código original conserva el valor del archivo. Un Código Nacional solo se usa si la fuente lo declara como tal. Una referencia del proveedor no se convierte en CN. Familia y subfamilia se guardan como etiquetas de la fuente. Precio y stock no pasan al maestro.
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
          {sharedMasterAllowed(rights) ? null : (
            <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
              Derechos de reutilización pendientes. El análisis queda en el área de revisión y no incorpora ninguna fila al maestro compartido.
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <Metric label="Filas" value={summary.rows} />
            <Metric label="Coincidencia de identificador" value={summary.identifierMatches} />
            <Metric label="Identidad validada" value={summary.identityValidated} />
            <Metric label="Identidad pendiente de verificar" value={summary.identityPending} />
            <Metric label="Conflicto de identidad" value={summary.identityConflicts} />
            <Metric label="Referencia nueva candidata" value={summary.newCandidates} />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <Metric label="Medicamentos CIMA" value={summary.medicines} />
            <Metric label="Efectos y accesorios validados" value={summary.accessories} />
            <Metric label="Parafarmacia declarada por la fuente" value={summary.declaredParapharmacy} />
            <Metric label="Duplicadas" value={summary.duplicates} />
            <Metric label="Rechazadas" value={summary.rejected} />
            <Metric label="Pendientes de clasificación" value={summary.pendingClassification} />
          </div>
          <div className="flex flex-wrap gap-3 text-sm">
            <a className="underline" href={`/catalogo/importaciones/${importId}/informe?formato=csv`}>Descargar informe CSV</a>
            <a className="underline" href={`/catalogo/importaciones/${importId}/informe?formato=xlsx`}>Descargar informe XLSX</a>
            <Link className="underline" href={`/catalogo?seccion=sincronizacion&importacion=${importId}`}>Consultar resultados</Link>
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
            <p className="text-muted-foreground">Una coincidencia de código no vincula la fila si la identidad está pendiente o en conflicto. Esas filas no se fusionan ni se dan de alta. Una referencia ausente de CIMA no se clasifica como parafarmacia.</p>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            {resume ? (
              <Button asChild type="button" variant="outline">
                <Link href="/catalogo?seccion=sincronizacion">Volver al historial</Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => setStep(3)}>Atrás</Button>
            )}
            <Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancelar importación</Button>
            {sharedMasterAllowed(rights) ? (
              <Button type="button" disabled={busy} onClick={confirm}>Confirmar importación</Button>
            ) : (
              <Button type="button" disabled={busy} onClick={finish}>Finalizar análisis sin incorporar</Button>
            )}
            <Button type="button" variant="outline" disabled={busy || !importId} onClick={openClassification}>Clasificación</Button>
          </div>
        </div>
      ) : null}

      {step === 5 && classification ? (
        <div className="space-y-3 text-sm">
          {classification.blocked ? (
            <p>{classification.reason}</p>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                <Metric label="Conocidos" value={classification.known} />
                <Metric label="Por reglas" value={classification.rule} />
                <Metric label="Necesitan IA" value={classification.needsModel} />
                <Metric label="Conflictos" value={classification.conflict} />
                <Metric label="Pendientes" value={classification.pending} />
                <Metric label="Estimación (céntimos)" value={classification.estimatedCents} />
              </div>
              <label className="block">
                Presupuesto máximo (céntimos)
                <Input className="mt-1 max-w-xs" type="number" min={1} value={budget} onChange={(event) => setBudget(event.target.value)} />
              </label>
              <Button type="button" disabled={busy} onClick={runClassification}>Ejecutar motor simulado</Button>
            </>
          )}
          <Button type="button" variant="outline" onClick={() => setStep(4)}>Volver a la previsualización</Button>
          {message ? <p>{message}</p> : null}
        </div>
      ) : null}

      {step === 6 && result ? (
        <div className="space-y-2 text-sm">
          {result.cancelled ? (
            <p>Importación cancelada. No se ha modificado el maestro. Identificador {String(result.import_id)}.</p>
          ) : result.finished ? (
            <p>Análisis finalizado sin incorporar referencias al maestro. Identificador {String(result.import_id)}.</p>
          ) : (
            <>
              <p>Identificador {String(result.import_id)}.</p>
              <p>Fecha: {String(result.confirmed_at ?? '')}. Autor: {String(result.actor_name ?? '')}.</p>
              <p>Procesados {formatSpanishNumber(Number(result.processed ?? 0))}. Altas {formatSpanishNumber(Number(result.created ?? 0))}. Actualizaciones {formatSpanishNumber(Number(result.updated ?? 0))}. Vinculaciones {formatSpanishNumber(Number(result.linked ?? 0))}.</p>
              <p>Rechazos {formatSpanishNumber(Number(result.rejected ?? 0))}. Errores {formatSpanishNumber(Number(result.errors ?? 0))}. Conflictos pendientes {formatSpanishNumber(Number(result.conflicts ?? 0))}. En revisión {formatSpanishNumber(Number(result.held ?? 0))}. Sin seleccionar {formatSpanishNumber(Number(result.skipped ?? 0))}.</p>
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
    <div className="min-w-0 rounded-md border border-border px-3 py-2">
      <div className="text-sm leading-5 text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{formatSpanishNumber(value)}</div>
    </div>
  );
}
