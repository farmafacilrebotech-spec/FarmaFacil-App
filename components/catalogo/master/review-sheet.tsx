'use client';

import { Check, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import { loadReviewDetailAction, reviewIntelligenceAction } from '@/app/(app)/catalogo/inteligencia-acciones';
import {
  attributeApplicability,
  attributeLabel,
  autoSelectable,
  formatSpanishCount,
  internalReference,
  originLabel,
  provenanceOf,
  reviewAllowed,
  reviewCells,
  scopeLabel,
  statusLabel,
} from '@/lib/catalog/intelligence/presentation';
import type { ReviewProduct, StoredProposal } from '@/lib/catalog/intelligence/store';

const ATTRIBUTE_ORDER = [
  'brand', 'family', 'subfamily', 'format', 'quantity', 'unit', 'manufacturer',
  'normalizedName', 'genericType', 'pack', 'abbreviation', 'inconsistency',
];

type Query = Record<string, string>;

export function ReviewSheet(input: {
  products: ReviewProduct[];
  total: number;
  page: number;
  pages: number;
  query: Query;
}) {
  const router = useRouter();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [product, setProduct] = useState<ReviewProduct | null>(null);
  const [rows, setRows] = useState<StoredProposal[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (!product) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setProduct(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product]);

  async function open(item: ReviewProduct) {
    setProduct(item);
    setRows([]);
    setSelected([]);
    setNotice('');
    setLoading(true);
    const result = await loadReviewDetailAction({
      fingerprint: item.fingerprint,
      jobId: item.jobId,
      rowIndex: item.rowIndex,
    });
    setLoading(false);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setRows(result.rows);
  }

  async function reload(item: ReviewProduct) {
    const result = await loadReviewDetailAction({
      fingerprint: item.fingerprint,
      jobId: item.jobId,
      rowIndex: item.rowIndex,
    });
    if (result.ok) setRows(result.rows);
    router.refresh();
  }

  const family = rows.find((row) => row.attribute === 'family')?.proposedValue ?? product?.family ?? null;
  const classified = rows.map((row) => ({
    row,
    applicability: attributeApplicability({
      attribute: row.attribute,
      value: row.proposedValue,
      family,
      evidence: row.evidence,
    }),
  })).sort((left, right) => ATTRIBUTE_ORDER.indexOf(left.row.attribute) - ATTRIBUTE_ORDER.indexOf(right.row.attribute));
  const decisions = classified.filter((item) => item.applicability === 'propuesto');
  const unknown = classified.filter((item) => item.applicability === 'desconocido');
  const skipped = classified.filter((item) => item.applicability === 'no_aplicable');
  const eligible = decisions.filter((item) => autoSelectable({
    value: item.row.proposedValue,
    applicability: item.applicability,
    method: item.row.method,
    protected: item.row.protected,
    discrepancy: item.row.discrepancy,
    status: item.row.validationStatus,
  }));
  const accepted = rows.filter((row) => row.validationStatus === 'accepted').length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{formatSpanishCount(input.total)} productos vigentes. Cada fila conserva su identidad aunque el nombre coincida.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-medium">Identificador</th>
              <SortHeader label="Nombre original" column="nombre" query={input.query} />
              <th className="px-2 py-2 font-medium">Marca</th>
              <th className="px-2 py-2 font-medium">Familia</th>
              <th className="px-2 py-2 font-medium">Subfamilia</th>
              <SortHeader label="Pendientes" column="pendientes" query={input.query} />
              <SortHeader label="Conflictos" column="conflictos" query={input.query} />
              <SortHeader label="Estado" column="estado" query={input.query} />
              <SortHeader label="Fuente" column="fuente" query={input.query} />
              <th className="px-2 py-2 font-medium">Acción</th>
            </tr>
          </thead>
          <tbody>
            {input.products.map((item) => (
              <tr key={`${item.fingerprint}-${item.scope}`} className="border-t border-border">
                <td className="whitespace-nowrap px-2 py-2">
                  {item.identifier ? item.identifier : (
                    <abbr title="Referencia interna abreviada. No es un código nacional ni un EAN.">{internalReference(item.fingerprint)}</abbr>
                  )}
                </td>
                <td className="max-w-[14rem] truncate px-2 py-1.5" title={item.originalName ?? 'Sin nombre'}>{item.originalName ?? 'Sin nombre'}</td>
                <td className="px-2 py-2">{item.brand ?? 'Sin propuesta'}</td>
                <td className="px-2 py-2">{item.family ?? 'Sin propuesta'}</td>
                <td className="px-2 py-2">{item.subfamily ?? 'Sin propuesta'}</td>
                <td className="px-2 py-2 tabular-nums">{formatSpanishCount(item.pendingCount)}</td>
                <td className="px-2 py-2 tabular-nums">{formatSpanishCount(item.conflictCount)}</td>
                <td className="px-2 py-2">{statusLabel(item.status)}</td>
                <td className="px-2 py-2">{originLabel(item.sourceName)}</td>
                <td className="px-2 py-2">
                  <button type="button" className="rounded-md bg-primary px-2 py-1 text-primary-foreground" onClick={() => open(item)}>Consultar detalle</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-3 text-sm">
        {input.page > 1 ? <Link className="underline" href={pageHref(input.query, input.page - 1)}>Anterior</Link> : null}
        <span>Página {formatSpanishCount(input.page)} de {formatSpanishCount(input.pages)}</span>
        {input.page < input.pages ? <Link className="underline" href={pageHref(input.query, input.page + 1)}>Siguiente</Link> : null}
      </div>
      {product ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Cerrar ficha" onClick={() => setProduct(null)} />
          <aside role="dialog" aria-modal="true" aria-labelledby={titleId} className="relative flex h-full w-full max-w-4xl flex-col overflow-y-auto bg-background p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 id={titleId} className="text-lg font-semibold">{product.originalName ?? 'Sin nombre'}</h2>
              <button ref={closeRef} type="button" className="rounded-md border border-border px-3 py-1 text-sm" onClick={() => setProduct(null)}>Cerrar</button>
            </div>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <Info label="Identificador" value={product.identifier ?? 'Sin identificador comercial acreditado'} />
              <Info label="Referencia interna" value={product.identifier ? 'No hace falta: hay identificador comercial' : `${internalReference(product.fingerprint)}. No es un código nacional ni un EAN.`} />
              <Info label="Fuente" value={`${originLabel(product.sourceName)} · ${product.sourceName ?? 'Sin fuente'}`} />
              <Info label="Ámbito" value={scopeLabel(product.scope)} />
              <Info label="Pendientes" value={formatSpanishCount(rows.length > 0 ? decisions.filter((item) => item.row.validationStatus === 'pending').length : product.pendingCount)} />
              <Info label="Aceptados" value={formatSpanishCount(accepted)} />
              <Info label="Conflictos" value={formatSpanishCount(rows.length > 0 ? rows.filter((row) => row.discrepancy).length : product.conflictCount)} />
              <Info label="Estado" value={statusLabel(product.status)} />
            </dl>
            {notice ? <p className="mt-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">{noticeText(notice)}</p> : null}
            {loading ? <p className="mt-4 text-sm">Cargando la ficha…</p> : null}
            {!loading ? (
              <>
                <p className="mt-4 text-sm text-muted-foreground">Una propuesta de reglas no es una propuesta de IA. Aceptar registra la revisión humana y no sustituye un dato protegido.</p>
                <form className="mt-3 space-y-3" action={async (formData) => {
                  formData.set('presentacion', 'ficha');
                  const result = await reviewIntelligenceAction(formData);
                  setNotice(typeof result === 'string' ? result : '');
                  setSelected([]);
                  await reload(product);
                }}>
                  <input type="hidden" name="apartado" value="revision" />
                  <div className="flex flex-wrap gap-2 text-sm">
                    <button type="button" className="rounded-md border border-border px-2 py-1" onClick={() => setSelected(eligible.map((item) => item.row.id))}>Seleccionar propuestas elegibles</button>
                    <button type="button" className="rounded-md border border-border px-2 py-1" onClick={() => setSelected([])}>Deseleccionar todas</button>
                    <span>{formatSpanishCount(selected.length)} seleccionados</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead className="text-xs text-muted-foreground">
                        <tr>{['Selección', 'Atributo', 'Valor existente o validado', 'Valor propuesto', 'Método', 'Estado', 'Acciones'].map((label) => <th key={label} className="px-2 py-2 font-medium">{label}</th>)}</tr>
                      </thead>
                      <tbody>
                        {decisions.map(({ row, applicability }) => {
                          const allowed = reviewAllowed({
                            value: row.proposedValue,
                            applicability,
                            method: row.method,
                            protected: row.protected,
                            discrepancy: row.discrepancy,
                          }) && row.validationStatus === 'pending';
                          const automatic = autoSelectable({
                            value: row.proposedValue,
                            applicability,
                            method: row.method,
                            protected: row.protected,
                            discrepancy: row.discrepancy,
                            status: row.validationStatus,
                          });
                          const cells = reviewCells({ method: row.method, value: row.proposedValue, discrepancy: row.discrepancy });
                          const provenance = provenanceOf(row.method, row.evidence);
                          return (
                            <tr key={row.id} className="border-t border-border align-top">
                              <td className="px-2 py-2">
                                {allowed ? (
                                  <input
                                    type="checkbox"
                                    name="ids"
                                    value={row.id}
                                    checked={selected.includes(row.id)}
                                    aria-label={`Seleccionar ${attributeLabel(row.attribute)}`}
                                    title={automatic ? 'Propuesta elegible para el lote' : 'Dato protegido. La revisión humana no sustituye el valor.'}
                                    onChange={(event) => setSelected((current) => event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id))}
                                  />
                                ) : null}
                              </td>
                              <td className="px-2 py-2">{attributeLabel(row.attribute)}</td>
                              <td className="px-2 py-2">{cells.existing}</td>
                              <td className="px-2 py-2">
                                {cells.proposed}
                                <span className="mt-1 block text-xs text-muted-foreground">{proposalHelp(cells.kind)}</span>
                              </td>
                              <td className="px-2 py-2">
                                {provenance.obtainedBy}
                                {provenance.fromCache ? <span className="mt-1 block text-xs text-muted-foreground">Recuperado después mediante caché</span> : null}
                              </td>
                              <td className="px-2 py-2">{statusLabel(row.validationStatus)}</td>
                              <td className="px-2 py-2">
                                {allowed ? (
                                  <span className="flex gap-1">
                                    <button className="rounded-md bg-primary p-1 text-primary-foreground" name="decision" value="accepted" type="submit" formAction={async (formData) => {
                                      formData.set('ids', row.id);
                                      formData.set('confirmar', 'si');
                                      formData.set('presentacion', 'ficha');
                                      formData.set('decision', 'accepted');
                                      const result = await reviewIntelligenceAction(formData);
                                      setNotice(typeof result === 'string' ? result : '');
                                      await reload(product);
                                    }} aria-label={`Aceptar ${attributeLabel(row.attribute)}`} title="Acepta esta propuesta. No modifica un dato protegido.">
                                      <Check className="h-4 w-4" />
                                    </button>
                                    <button className="rounded-md border border-border p-1" name="decision" value="rejected" type="submit" formAction={async (formData) => {
                                      formData.set('ids', row.id);
                                      formData.set('confirmar', 'si');
                                      formData.set('presentacion', 'ficha');
                                      formData.set('decision', 'rejected');
                                      const result = await reviewIntelligenceAction(formData);
                                      setNotice(typeof result === 'string' ? result : '');
                                      await reload(product);
                                    }} aria-label={`Rechazar ${attributeLabel(row.attribute)}`} title="Rechaza esta propuesta. No modifica un dato protegido.">
                                      <X className="h-4 w-4" />
                                    </button>
                                  </span>
                                ) : <span className="text-xs text-muted-foreground">Sin acción</span>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <label className="flex gap-2 text-sm">
                    <input type="checkbox" name="confirmar" value="si" />
                    Confirmo la revisión de los atributos seleccionados. La confianza del modelo no aprueba nada.
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button className="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground" name="decision" value="accepted" type="submit">Aceptar seleccionadas</button>
                    <button className="rounded-md border border-border px-3 py-1 text-sm" name="decision" value="rejected" type="submit">Rechazar seleccionadas</button>
                  </div>
                </form>
                <details className="mt-4 rounded-md border border-border p-3 text-sm">
                  <summary>Atributos desconocidos ({formatSpanishCount(unknown.length)})</summary>
                  <p className="mt-2 text-muted-foreground">Falta información para decidir. No se interpretan como atributos ajenos al producto.</p>
                  <AttributeList rows={unknown.map((item) => item.row)} />
                </details>
                <details className="mt-2 rounded-md border border-border p-3 text-sm">
                  <summary>Atributos no aplicables ({formatSpanishCount(skipped.length)})</summary>
                  <p className="mt-2 text-muted-foreground">Solo aparecen cuando hay evidencia de que el atributo no corresponde a este producto.</p>
                  <AttributeList rows={skipped.map((item) => item.row)} />
                </details>
                <details className="mt-2 rounded-md border border-border p-3 text-sm">
                  <summary>Información técnica y trazabilidad</summary>
                  <p className="mt-2">Trabajo: {product.jobId}</p>
                  <p>Identidad: {product.fingerprint}</p>
                  <ul className="mt-2 space-y-2">
                    {rows.map((row) => {
                      const provenance = provenanceOf(row.method, row.evidence);
                      return (
                        <li key={row.id}>
                          <strong>{attributeLabel(row.attribute)}.</strong> Evidencia: {row.evidence ?? 'Sin evidencia'}.
                          {' '}Motivo: {row.abstentionReason ?? row.discrepancy ?? 'Sin motivo técnico'}.
                          {' '}Caché: {provenance.fromCache ? 'recuperado posteriormente' : 'no'}.
                          {' '}Procedencia reconocida: {provenance.obtainedBy}.
                          {' '}Versión de reglas: {row.promptVersion}. Taxonomía: {row.taxonomyVersion ?? 'No registrada'}.
                          {' '}Modelo: {row.model ?? 'Sin modelo'}.
                          {' '}Protección persistida: {row.protected ? 'sí' : 'no. Un trabajo histórico puede haber resuelto el valor antes de guardar esta marca. Aceptarlo no reescribe el valor ni lo da por verificado.'}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </>
            ) : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function AttributeList({ rows }: { rows: StoredProposal[] }) {
  if (rows.length === 0) return <p className="mt-2">Sin atributos en este grupo.</p>;
  return (
    <ul className="mt-2 space-y-1">
      {rows.map((row) => <li key={row.id}>{attributeLabel(row.attribute)}: {row.evidence ?? row.abstentionReason ?? 'Sin evidencia suficiente'}</li>)}
    </ul>
  );
}

function proposalHelp(kind: 'reglas' | 'ia' | 'ninguna'): string {
  if (kind === 'ia') return 'Propuesta de IA, pendiente de revisión.';
  if (kind === 'reglas') return 'Propuesta de reglas. No hay propuesta de IA.';
  return 'Sin propuesta válida.';
}

function noticeText(code: string): string {
  if (code === 'confirmacion') return 'La revisión por lotes necesita la confirmación marcada.';
  if (code === 'aceptadas') return 'Se han aceptado solo los atributos con propuesta revisable.';
  if (code === 'rechazadas') return 'Se han rechazado los atributos seleccionados que admitían revisión.';
  if (code === 'sesion') return 'La sesión no permite revisar.';
  return code;
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-muted-foreground">{label}</dt><dd>{value}</dd></div>;
}

function SortHeader({ label, column, query }: { label: string; column: string; query: Query }) {
  const active = (query.orden || 'nombre') === column;
  const next = active && query.dir !== 'desc' ? 'desc' : 'asc';
  const direction = active ? (query.dir === 'desc' ? 'Orden descendente.' : 'Orden ascendente.') : '';
  return (
    <th className="px-2 py-2 font-medium">
      <Link href={listHref(query, { orden: column, dir: next, pagina: undefined })} aria-label={`${label}. ${direction} Activar para cambiar el orden.`}>{label}</Link>
    </th>
  );
}

function listHref(query: Query, extra: Record<string, string | undefined>): string {
  const params = new URLSearchParams({ seccion: 'enriquecimiento', apartado: 'revision' });
  for (const [key, value] of Object.entries({ ...query, ...extra })) {
    if (value && key !== 'detalle' && key !== 'trabajoDetalle' && key !== 'fila') params.set(key, value);
  }
  return `/catalogo?${params.toString()}`;
}

function pageHref(query: Query, page: number): string {
  return listHref(query, { pagina: String(page), detalle: undefined });
}
