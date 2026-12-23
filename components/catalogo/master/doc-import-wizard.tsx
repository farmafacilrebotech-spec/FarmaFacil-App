'use client';

import * as React from 'react';
import Link from 'next/link';

import {
  catalogAiStatusAction,
  estimateDocumentaryImportAction,
  inspectDocumentarySpreadsheetAction,
  processDocumentaryImportAction,
  startDocumentaryImportAction,
} from '@/app/(app)/catalogo/importar-ia-acciones';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { UNIVERSAL_PROVIDER_TYPES, REUSE_RIGHTS_UI_OPTIONS, providerLabel, reuseLabel } from '@/lib/catalog/universal-import';
import { CATALOG_AI_DISCLOSURE } from '@/lib/catalog/doc-import/ai-disclosure';

type SheetState = {
  name: string;
  kind: string;
  reason: string | null;
  headerRow: number;
  headers: string[];
  mapping: Record<string, number | null>;
  include: boolean;
};

export function DocImportWizard({ active, importId }: { active: boolean; importId?: string }) {
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [estimate, setEstimate] = React.useState<string | null>(null);
  const [currentId, setCurrentId] = React.useState(importId ?? '');
  const formRef = React.useRef<HTMLFormElement>(null);
  const [mode, setMode] = React.useState<'conventional' | 'ai' | 'incomplete'>('conventional');
  const [aiConfigured, setAiConfigured] = React.useState(false);
  const [aiPending, setAiPending] = React.useState<string[]>([]);
  const [layoutJson, setLayoutJson] = React.useState('');
  const [sheets, setSheets] = React.useState<SheetState[]>([]);
  const [detected, setDetected] = React.useState(false);
  const [fields, setFields] = React.useState({
    sourceName: '',
    providerType: 'laboratory',
    laboratory: '',
    brand: '',
    catalogOn: '',
    edition: '',
    documentType: 'catalog',
  });

  React.useEffect(() => {
    if (importId) window.location.replace(`/catalogo/revision/${importId}`);
  }, [importId]);

  React.useEffect(() => {
    void catalogAiStatusAction().then((result) => {
      if (!result.ok) return;
      setAiConfigured(result.configured);
      setAiPending(result.audit.pending.filter((item): item is string => Boolean(item)));
    });
  }, []);

  if (!active && !currentId) return null;

  const persistLayout = (next: SheetState[]) => {
    setLayoutJson(JSON.stringify({
      sheets: next.map((item) => ({
        name: item.name,
        include: item.include,
        headerRow: item.headerRow,
        mapping: item.mapping,
      })),
    }));
  };

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-medium">{currentId ? 'Revisión del catálogo importado' : 'Importar catálogo de laboratorio'}</h2>
          <p className="text-sm text-muted-foreground">
            Selecciona el archivo. FarmaFácil propone proveedor, hojas y columnas. Los derechos de utilización no se conceden automáticamente. El PVPR se conserva como dato del catálogo.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/catalogo?seccion=importaciones">Cerrar</Link>
        </Button>
      </div>

      {!aiConfigured ? (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          La IA del Maestro no está configurada. Las modalidades con IA permanecen desactivadas. El análisis convencional puede continuar.
          {aiPending.length ? ` Pendiente: ${aiPending.join(' ')}` : ''}
        </p>
      ) : (
        <p className="rounded-md border p-3 text-sm">IA del Maestro configurada con presupuesto máximo de 2 €. Los documentos reales solo se envían si marcas la autorización de procesamiento con IA.</p>
      )}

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
            if (layoutJson) data.set('layout', layoutJson);
            data.set('modo', mode);
            if (mode !== 'conventional') {
              const estimated = await estimateDocumentaryImportAction(data);
              if (!estimated.ok) {
                setBusy(false);
                setError(estimated.error);
                return;
              }
              setEstimate(`Coste estimado de IA: ${estimated.estimate.estimatedEur.toFixed(4)} €. Techo: ${estimated.estimate.ceilingEur.toFixed(4)} €.`);
              if (data.get('autorizarIaOpenAI') !== '1') {
                setBusy(false);
                setError(estimated.gate.reason || 'No se envían documentos reales a servicios externos hasta autorización expresa.');
                return;
              }
              if (!estimated.gate.allowed) {
                setBusy(false);
                setError(estimated.gate.reason);
                return;
              }
              if (data.get('aceptarEstimacion') !== '1') {
                setBusy(false);
                setError('Revisa la estimación y marca la aceptación antes de analizar.');
                return;
              }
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
            window.location.assign(`/catalogo/revision/${started.id}`);
          }}
        >
          <label className="text-sm md:col-span-2">Catálogo PDF, XLSX, CSV o ZIP
            <Input
              name="catalog"
              type="file"
              required
              accept=".pdf,.xlsx,.csv,.zip"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setBusy(true);
                setError(null);
                const data = new FormData();
                data.set('catalog', file);
                const inspected = await inspectDocumentarySpreadsheetAction(data);
                setBusy(false);
                if (!inspected.ok) {
                  setError(inspected.error);
                  return;
                }
                const nextSheets = inspected.sheets.map((sheet) => ({
                  name: sheet.name,
                  kind: sheet.kind,
                  reason: sheet.reason,
                  headerRow: sheet.headerRow,
                  headers: sheet.headers,
                  mapping: sheet.mapping,
                  include: sheet.include,
                }));
                setSheets(nextSheets);
                persistLayout(nextSheets);
                setDetected(true);
                setAiConfigured(inspected.aiConfigured);
                setAiPending(inspected.aiPending.filter((item): item is string => Boolean(item)));
                setFields({
                  sourceName: inspected.detected.sourceName,
                  providerType: inspected.detected.providerType,
                  laboratory: inspected.detected.laboratory,
                  brand: inspected.detected.brands.join(', '),
                  catalogOn: inspected.detected.catalogOn,
                  edition: inspected.detected.edition,
                  documentType: inspected.detected.documentType,
                });
                setEstimate(`Referencias estimadas: ${inspected.detected.estimatedPresentations}. Coste IA estimado: ${inspected.estimate.estimatedEur.toFixed(4)} €. Techo: ${inspected.estimate.ceilingEur.toFixed(4)} €.`);
              }}
            />
          </label>

          {detected ? (
            <>
              <label className="text-sm">Proveedor<Input name="sourceName" required value={fields.sourceName} onChange={(event) => setFields({ ...fields, sourceName: event.target.value })} /></label>
              <label className="text-sm">Tipo de proveedor
                <select name="providerType" className="mt-1 w-full rounded-md border px-2 py-2" value={fields.providerType} onChange={(event) => setFields({ ...fields, providerType: event.target.value })}>
                  {UNIVERSAL_PROVIDER_TYPES.map((item) => <option key={item} value={item}>{providerLabel(item)}</option>)}
                </select>
              </label>
              <label className="text-sm">Laboratorio<Input name="laboratory" value={fields.laboratory} onChange={(event) => setFields({ ...fields, laboratory: event.target.value })} /></label>
              <label className="text-sm">Marca o marcas<Input name="brand" value={fields.brand} onChange={(event) => setFields({ ...fields, brand: event.target.value })} /></label>
              <label className="text-sm">Fecha del catálogo<Input name="catalogOn" type="date" value={fields.catalogOn} onChange={(event) => setFields({ ...fields, catalogOn: event.target.value })} /></label>
              <label className="text-sm">Edición<Input name="edition" value={fields.edition} onChange={(event) => setFields({ ...fields, edition: event.target.value })} /></label>
              <label className="text-sm">Tipo de documento
                <select name="documentType" className="mt-1 w-full rounded-md border px-2 py-2" value={fields.documentType} onChange={(event) => setFields({ ...fields, documentType: event.target.value })}>
                  <option value="catalog">Catálogo</option>
                  <option value="technical_sheet">Ficha técnica</option>
                  <option value="photo_pack">Paquete de fotografías</option>
                  <option value="other">Otro</option>
                </select>
              </label>
              <label className="text-sm">Derechos de textos
                <select name="rights" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="unreviewed">
                  {REUSE_RIGHTS_UI_OPTIONS.map((item) => <option key={item} value={item}>{reuseLabel(item)}</option>)}
                </select>
              </label>
              <label className="text-sm">Derechos de imágenes
                <select name="imageRights" className="mt-1 w-full rounded-md border px-2 py-2" defaultValue="unreviewed">
                  {REUSE_RIGHTS_UI_OPTIONS.map((item) => <option key={item} value={item}>{reuseLabel(item)}</option>)}
                </select>
              </label>
              <p className="text-sm text-muted-foreground md:col-span-2">Los derechos permanecen pendientes de revisión. No se conceden al detectar el archivo.</p>
              <label className="text-sm">Alcance de la autorización<Input name="scope" placeholder="Uso interno del Maestro" /></label>
              <label className="text-sm">Vencimiento<Input name="expiresOn" type="date" /></label>
              <label className="text-sm">Límite máximo de IA (€)<Input name="maxEur" type="number" step="0.01" max="2" defaultValue="2" /></label>
            </>
          ) : (
            <>
              <input type="hidden" name="sourceName" value="" />
              <input type="hidden" name="providerType" value="laboratory" />
              <input type="hidden" name="rights" value="unreviewed" />
              <input type="hidden" name="imageRights" value="unreviewed" />
            </>
          )}

          <input type="hidden" name="layout" value={layoutJson} />
          <input type="hidden" name="modo" value={mode} />
          {sheets.length ? (
            <div className="space-y-3 md:col-span-2 rounded-md border p-3 text-sm">
              <p className="font-medium">Hojas de productos y correspondencia de columnas</p>
              <p className="text-muted-foreground">Las hojas de notas, condiciones, descuentos e instrucciones quedan excluidas. Puedes corregir la propuesta antes de procesar.</p>
              {sheets.map((sheet, sheetIndex) => (
                <div key={sheet.name} className="space-y-2 border-t pt-2">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={sheet.include}
                      onChange={(event) => {
                        const next = sheets.map((item, index) => index === sheetIndex ? { ...item, include: event.target.checked, kind: event.target.checked ? 'products' : 'excluded' } : item);
                        setSheets(next);
                        persistLayout(next);
                      }}
                    />
                    {sheet.name} {sheet.reason ? `· ${sheet.reason}` : ''} {sheet.headerRow ? `· cabecera ${sheet.headerRow}` : ''}
                  </label>
                  {sheet.include ? (
                    <>
                      <label>Fila de cabecera
                        <Input
                          type="number"
                          min={0}
                          value={sheet.headerRow}
                          onChange={(event) => {
                            const headerRow = Number(event.target.value) || 0;
                            const next = sheets.map((item, index) => index === sheetIndex ? { ...item, headerRow } : item);
                            setSheets(next);
                            persistLayout(next);
                          }}
                        />
                      </label>
                      <div className="grid gap-2 md:grid-cols-2">
                        {[
                          ['name', 'Nombre'],
                          ['supplierRef', 'Código proveedor'],
                          ['format', 'Presentación'],
                          ['descriptionFull', 'Descripción'],
                          ['brand', 'Marca'],
                          ['recommendedPrice', 'PVPR recomendado'],
                          ['cn', 'CN'],
                          ['ean', 'EAN'],
                        ].map(([field, label]) => (
                          <label key={field}>{label}
                            <select
                              className="mt-1 w-full rounded-md border px-2 py-2"
                              value={sheet.mapping[field] ?? ''}
                              onChange={(event) => {
                                const value = event.target.value === '' ? null : Number(event.target.value);
                                const next = sheets.map((item, index) => index === sheetIndex ? { ...item, mapping: { ...item.mapping, [field]: value } } : item);
                                setSheets(next);
                                persistLayout(next);
                              }}
                            >
                              <option value="">Sin asignar</option>
                              {sheet.headers.map((header, column) => (
                                <option key={`${sheet.name}-${column}`} value={column}>{column + 1}. {header || `Columna ${column + 1}`}</option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    </>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {detected ? (
            <>
              <label className="text-sm">ZIP de fotografías opcional<Input name="photos" type="file" accept=".zip" /></label>
              <label className="text-sm">Documento acreditativo<Input name="authorization" type="file" accept=".pdf,.png,.jpg,.jpeg" /></label>
              <fieldset className="space-y-2 md:col-span-2">
                <legend className="text-sm font-medium">Modalidad</legend>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="modoVisible" checked={mode === 'conventional'} onChange={() => setMode('conventional')} /> Extracción convencional
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="modoVisible" disabled={!aiConfigured} checked={mode === 'ai'} onChange={() => setMode('ai')} /> Extracción y enriquecimiento con IA
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="modoVisible" disabled={!aiConfigured} checked={mode === 'incomplete'} onChange={() => setMode('incomplete')} /> Enriquecer únicamente campos incompletos
                </label>
              </fieldset>
              {mode !== 'conventional' ? (
                <>
                  <p className="text-sm md:col-span-2">{CATALOG_AI_DISCLOSURE}</p>
                  <label className="flex items-start gap-2 text-sm md:col-span-2">
                    <input type="checkbox" name="autorizarIaOpenAI" value="1" />
                    Autorizo el procesamiento de este catálogo mediante la API de OpenAI para completar las fichas de productos
                  </label>
                  <label className="flex items-center gap-2 text-sm md:col-span-2">
                    <input type="checkbox" name="aceptarEstimacion" value="1" /> Acepto la estimación y el límite máximo antes de procesar
                  </label>
                </>
              ) : (
                <p className="text-sm text-muted-foreground md:col-span-2">La extracción convencional no consume IA ni pide aceptar presupuesto.</p>
              )}
              {estimate ? <p className="text-sm md:col-span-2">{estimate}</p> : null}
              <div className="md:col-span-2">
                <Button type="submit" disabled={busy}>{busy ? 'Analizando…' : 'Procesar catálogo'}</Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground md:col-span-2">{busy ? 'Analizando estructura…' : 'Selecciona un archivo para detectar su estructura.'}</p>
          )}
        </form>
      ) : null}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {currentId ? (
        <p className="text-sm">
          El catálogo está listo para revisar.{' '}
          <Link className="underline" href={`/catalogo/revision/${currentId}`}>Abrir revisión independiente</Link>
        </p>
      ) : null}
    </Card>
  );
}
