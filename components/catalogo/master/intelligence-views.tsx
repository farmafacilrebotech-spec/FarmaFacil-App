import Link from 'next/link';

import {
  cancelIntelligenceAction,
  reviewIntelligenceAction,
  runSyntheticIntelligenceAction,
} from '@/app/(app)/catalogo/inteligencia-acciones';
import { ReviewSheet } from '@/components/catalogo/master/review-sheet';
import type { DictionaryEntry } from '@/lib/catalog/intelligence/schema';
import type { ControlledPreview } from '@/lib/catalog/intelligence/controlled-flow';
import type {
  EnrichmentSummary,
  IntelligenceJob,
  ReviewProduct,
  StoredProposal,
} from '@/lib/catalog/intelligence/store';
import {
  attributeApplicability,
  attributeLabel,
  formatEuroAmount,
  formatSpanishCount,
  methodLabel,
  originLabel,
  reviewAllowed,
  scopeLabel,
  statusLabel,
} from '@/lib/catalog/intelligence/presentation';

export const APARTADOS = [
  ['resumen', 'Resumen'],
  ['trabajos', 'Trabajos'],
  ['revision', 'Revisión de productos'],
  ['diccionarios', 'Diccionarios y reglas'],
  ['evaluacion', 'Evaluación y costes'],
] as const;

export type Apartado = (typeof APARTADOS)[number][0];

type Score = { labeled: number; hits: number; inventions: number };

export type EvaluationView = {
  localBrandNote: string;
  localEstimateEur: number;
  previous: { calls: number; eur: number; inputTokens: number; outputTokens: number };
  external: { calls: number; eur: number; usd: number; inputTokens: number; outputTokens: number; protected: number; cacheDifferences: number; callsAvoided: number };
  regressionRules: Score;
  regressionHybrid: Score;
};

function href(apartado: Apartado, extra?: Record<string, string | undefined>): string {
  const params = new URLSearchParams({ seccion: 'enriquecimiento', apartado });
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (value) params.set(key, value);
  }
  return `/catalogo?${params.toString()}`;
}

export function EnrichmentTabs({ current }: { current: Apartado }) {
  return (
    <nav aria-label="Apartados del enriquecimiento" className="flex flex-wrap gap-2">
      {APARTADOS.map(([id, label]) => (
        <Link
          key={id}
          href={href(id)}
          aria-current={current === id ? 'page' : undefined}
          className={`rounded-md border px-3 py-2 text-sm ${current === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-accent'}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function Notice({ code }: { code?: string }) {
  if (!code) return null;
  const text = code === 'confirmacion'
    ? 'La revisión por lotes necesita una confirmación explícita.'
    : code === 'aceptadas'
      ? 'Se han aceptado solo los atributos con propuesta revisable.'
      : code === 'rechazadas'
        ? 'Se han rechazado los atributos seleccionados que admitían revisión.'
        : code === 'sintetica'
          ? 'El trabajo sintético ha terminado. No ha publicado productos ni ha llamado a un proveedor externo.'
          : code === 'presupuesto'
            ? 'Indica un presupuesto en euros mayor que cero.'
            : code;
  return <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">{text}</p>;
}

function Indicator({ label, value, href: target }: { label: string; value: string; href: string }) {
  return (
    <Link href={target} className="rounded-md border border-border p-3 hover:bg-accent">
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </Link>
  );
}

export function SummaryView({ summary, jobs, preview, simulation }: {
  summary: EnrichmentSummary;
  jobs: number;
  preview: ControlledPreview;
  simulation?: string;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-md border border-border p-4">
        <h2 className="font-semibold">Estado del servicio</h2>
        <ul className="mt-2 space-y-1 text-sm">
          <li>Servicio de IA: desactivado.</li>
          <li>Automatización general: desactivada.</li>
          <li>Publicación: ningún producto sale del maestro desde esta pantalla.</li>
          <li>Entorno: base aislada de pruebas. Los trabajos visibles son sintéticos.</li>
        </ul>
      </section>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Indicator label="Productos únicos vigentes" value={formatSpanishCount(summary.products)} href={href('revision')} />
        <Indicator label="Atributos vigentes" value={formatSpanishCount(summary.attributes)} href={href('revision', { vista: 'atributos' })} />
        <Indicator label="Productos pendientes" value={formatSpanishCount(summary.productsPending)} href={href('revision', { filtro: 'pendientes' })} />
        <Indicator label="Atributos pendientes" value={formatSpanishCount(summary.attributesPending)} href={href('revision', { filtro: 'pendientes', vista: 'atributos' })} />
        <Indicator label="Conflictos" value={formatSpanishCount(summary.conflicts)} href={href('revision', { filtro: 'conflictos' })} />
        <Indicator label="Atributos desconocidos" value={formatSpanishCount(summary.unknown)} href={href('revision', { filtro: 'desconocidos' })} />
        <Indicator label="Atributos no aplicables" value={formatSpanishCount(summary.notApplicable)} href={href('revision', { filtro: 'no-aplicables' })} />
        <Indicator label="Propuestas de IA" value={formatSpanishCount(summary.modelProposals)} href={href('revision', { filtro: 'ia' })} />
        <Indicator label="Correcciones humanas" value={formatSpanishCount(summary.humanCorrections)} href={href('revision', { filtro: 'aceptados', vista: 'atributos' })} />
        <Indicator label="Trabajos con errores" value={formatSpanishCount(summary.jobErrors)} href={href('trabajos')} />
      </section>
      <section className="grid gap-3 md:grid-cols-3">
        <article className="rounded-md border border-border p-3 text-sm">
          <h3 className="font-medium">Datos sintéticos</h3>
          <p className="mt-1 tabular-nums">{formatSpanishCount(summary.syntheticProducts)} productos vigentes</p>
          <p className="text-muted-foreground">{formatSpanishCount(summary.historicalAttributes)} filas históricas en {formatSpanishCount(jobs)} ejecuciones.</p>
        </article>
        <article className="rounded-md border border-border p-3 text-sm">
          <h3 className="font-medium">Datos autorizados</h3>
          <p className="mt-1">Las evaluaciones externas no escribieron propuestas en el maestro.</p>
          <p className="tabular-nums text-muted-foreground">{formatSpanishCount(summary.authorizedProducts)} productos de evaluación en revisión.</p>
        </article>
        <article className="rounded-md border border-border p-3 text-sm">
          <h3 className="font-medium">Datos comerciales</h3>
          <p className="mt-1 tabular-nums">{formatSpanishCount(summary.commercialProducts)} productos comerciales en esta revisión.</p>
          <p className="text-muted-foreground">Hefame no está incorporado ni enviado a IA.</p>
        </article>
      </section>
      <ControlledPreviewView preview={preview} simulation={simulation} />
    </div>
  );
}

const PREVIEW_GROUPS = [
  ['reconocidos', 'Reconocidos en el maestro'],
  ['reglas', 'Resueltos mediante reglas'],
  ['nuevos', 'Nuevos candidatos'],
  ['ia', 'Con propuesta de IA simulada'],
  ['revision', 'Pendientes de revisión'],
  ['conflictos', 'Con conflictos'],
  ['bloqueados', 'Bloqueados'],
] as const;

function ControlledPreviewView({ preview, simulation }: { preview: ControlledPreview; simulation?: string }) {
  const visible = preview.items.filter((item) => !item.duplicate && matchesSimulation(item, simulation));
  return (
    <section className="space-y-3 rounded-md border border-primary/40 bg-primary/5 p-4">
      <h2 className="font-semibold">Previsualización controlada</h2>
      <p className="text-sm text-muted-foreground">
        Simulación local del archivo sintético. No llama a un proveedor, no incorpora al maestro y no publica.
        {` ${formatSpanishCount(preview.products)} productos y ${formatSpanishCount(preview.attributes)} atributos. `}
        Sin esta política quedarían {formatSpanishCount(preview.attributes)} tareas; con ella quedan {formatSpanishCount(preview.reviewAttributes)} atributos por revisar.
        Coste estimado {formatEuroAmount(preview.estimatedCents / 100)}. Coste medido {formatEuroAmount(preview.measuredCents)}.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Indicator label="Productos analizados" value={formatSpanishCount(preview.products)} href={href('resumen')} />
        {PREVIEW_GROUPS.map(([id, label]) => (
          <Indicator key={id} label={label} value={formatSpanishCount(previewCount(preview, id))} href={href('resumen', { simulacion: id })} />
        ))}
      </div>
      {simulation ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>{['Farmacia', 'Nombre', 'Precio', 'Stock', 'Motivo'].map((label) => <th key={label} className="px-2 py-2 font-medium">{label}</th>)}</tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={`${item.pharmacyId}-${item.fingerprint}-${item.name}`} className="border-t border-border align-top">
                  <td className="px-2 py-2">{item.pharmacyId}</td>
                  <td className="px-2 py-2">{item.name}</td>
                  <td className="px-2 py-2 tabular-nums">{item.priceCents == null ? 'Sin precio' : formatEuroAmount(item.priceCents / 100)}</td>
                  <td className="px-2 py-2 tabular-nums">{item.stock == null ? 'Sin stock' : formatSpanishCount(item.stock)}</td>
                  <td className="px-2 py-2">{item.reasons[0] ?? 'Resuelto sin tarea de revisión'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function previewCount(preview: ControlledPreview, id: (typeof PREVIEW_GROUPS)[number][0]): number {
  return preview.items.filter((item) => !item.duplicate && matchesSimulation(item, id)).length;
}

function matchesSimulation(item: ControlledPreview['items'][number], simulation?: string): boolean {
  if (!simulation) return false;
  const pending = item.decisions.some((decision) => decision.status === 'pending');
  const rules = item.decisions.some((decision) => decision.status === 'automatic' && (decision.lane === 'classification' || decision.lane === 'deterministic'));
  if (simulation === 'reconocidos') return item.recognized;
  if (simulation === 'reglas') return rules && !item.blocked && !pending;
  if (simulation === 'nuevos') return !item.recognized && !item.blocked;
  if (simulation === 'ia') return item.decisions.some((decision) => decision.lane === 'ai');
  if (simulation === 'revision') return pending || item.blocked;
  if (simulation === 'conflictos') return item.decisions.some((decision) => decision.lane === 'conflict');
  if (simulation === 'bloqueados') return item.blocked;
  return false;
}

export function JobsView({ jobs, selected }: { jobs: IntelligenceJob[]; selected?: string }) {
  const current = jobs.find((job) => job.id === selected);
  return (
    <div className="space-y-4">
      <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Estos trabajos son operativos y sintéticos. Su coste medido es cero porque no llamaron a un proveedor. El coste de las evaluaciones externas está en Evaluación y costes.
      </p>
      <form action={runSyntheticIntelligenceAction} className="flex flex-wrap items-end gap-2 rounded-md border border-border p-3">
        <label className="text-sm">
          Presupuesto máximo del trabajo simulado
          <span className="mt-1 flex items-center gap-2">
            <input name="presupuestoEuros" type="number" min="0.01" step="0.01" defaultValue="1.00" className="w-28 rounded-md border border-border px-2 py-1" />
            <span>euros</span>
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">El motor guarda este tope en céntimos. 1,00 € corresponde a los 100 céntimos que ya se enviaban. El presupuesto efectivo no cambia.</span>
        </label>
        <button type="submit" className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">Ejecutar conjunto sintético</button>
      </form>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              {['Trabajo', 'Fuente', 'Entorno', 'Fecha', 'Autor', 'Estado', 'Productos', 'Atributos', 'Llamadas', 'Tokens', 'Coste estimado', 'Coste medido', 'Acciones'].map((label) => (
                <th key={label} className="px-2 py-2 font-medium">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.id} className="border-t border-border align-top">
                <td className="px-2 py-2">Conjunto sintético</td>
                <td className="px-2 py-2">{job.sourceName ?? 'Sin fuente'}</td>
                <td className="px-2 py-2">Aislado de pruebas</td>
                <td className="px-2 py-2">{new Date(job.createdAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}</td>
                <td className="px-2 py-2">{job.actorName ?? 'No registrado'}</td>
                <td className="px-2 py-2">{statusLabel(job.status)}</td>
                <td className="px-2 py-2 tabular-nums">{formatSpanishCount(job.productCount ?? job.processedRows)}</td>
                <td className="px-2 py-2 tabular-nums">{formatSpanishCount(job.attributeCount ?? 0)}</td>
                <td className="px-2 py-2">0</td>
                <td className="px-2 py-2 tabular-nums">{formatSpanishCount(job.promptTokens + job.completionTokens)}</td>
                <td className="px-2 py-2 tabular-nums">{formatEuroAmount(job.estimatedCents / 100)} <span className="text-muted-foreground">estimado</span></td>
                <td className="px-2 py-2 tabular-nums">{formatEuroAmount(job.spentCents / 100)} <span className="text-muted-foreground">medido</span></td>
                <td className="px-2 py-2">
                  <Link className="underline" href={href('trabajos', { trabajo: job.id })}>Detalle</Link>
                  {job.status === 'running' || job.status === 'queued' ? (
                    <form action={cancelIntelligenceAction} className="mt-1">
                      <input type="hidden" name="job" value={job.id} />
                      <button type="submit" className="underline">Cancelar</button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {current ? (
        <article className="rounded-md border border-border p-4 text-sm">
          <h2 className="font-semibold">Detalle de la ejecución</h2>
          <p className="mt-2">Identificador: {current.id}</p>
          <p>Ámbito: {scopeLabel(current.scope)}</p>
          <p>Filas previstas: {formatSpanishCount(current.totalRows)}. Filas procesadas: {formatSpanishCount(current.processedRows)}.</p>
          <p>Intentos: {formatSpanishCount(current.attempts)}. Llamadas externas: 0.</p>
          <p>{current.lastError ? `Error: ${current.lastError}` : 'Sin error registrado.'}</p>
          <Link className="mt-2 inline-block underline" href={href('revision', { trabajo: current.id })}>Ver productos de esta ejecución</Link>
        </article>
      ) : null}
    </div>
  );
}

export function ReviewView(input: {
  products: { total: number; rows: ReviewProduct[] };
  options: { brands: string[]; families: string[]; subfamilies: string[] };
  sources: string[];
  jobs: IntelligenceJob[];
  query: Record<string, string>;
  attributeRows: { total: number; rows: StoredProposal[] };
}) {
  const page = Math.max(1, Number(input.query.pagina ?? '1') || 1);
  const pages = Math.max(1, Math.ceil(input.products.total / 20));
  const filters = [
    ['pendientes', 'Pendientes de revisión'],
    ['aceptados', 'Aceptados'],
    ['rechazados', 'Rechazados'],
    ['conflictos', 'Conflictos'],
    ['ia', 'Propuestas de IA'],
    ['desconocidos', 'Atributos desconocidos'],
    ['no-aplicables', 'Atributos no aplicables'],
  ] as const;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <Link className={`rounded-md border px-3 py-1 ${input.query.vista === 'atributos' ? 'border-border' : 'border-primary'}`} href={href('revision', { ...input.query, vista: undefined, detalle: undefined })}>Vista por producto</Link>
        <Link className={`rounded-md border px-3 py-1 ${input.query.vista === 'atributos' ? 'border-primary' : 'border-border'}`} href={href('revision', { ...input.query, vista: 'atributos' })}>Vista avanzada por atributos</Link>
      </div>
      <form className="grid gap-2 rounded-md border border-border p-3 md:grid-cols-4" method="get">
        <input type="hidden" name="seccion" value="enriquecimiento" />
        <input type="hidden" name="apartado" value="revision" />
        <input name="q" defaultValue={input.query.q ?? ''} placeholder="Buscar producto, marca o identificador" className="rounded-md border border-border px-2 py-1 text-sm md:col-span-2" />
        <Select name="fuente" label="Fuente" value={input.query.fuente} options={input.sources} />
        <Select name="trabajo" label="Trabajo" value={input.query.trabajo} options={input.jobs.map((job) => job.id)} labels={input.jobs.map((job) => `${job.sourceName ?? 'Trabajo'} · ${new Date(job.createdAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })}`)} />
        <Select name="marca" label="Marca" value={input.query.marca} options={input.options.brands} />
        <Select name="familia" label="Familia" value={input.query.familia} options={input.options.families} />
        <Select name="subfamilia" label="Subfamilia" value={input.query.subfamilia} options={input.options.subfamilies} />
        <Select name="filtro" label="Situación" value={input.query.filtro} options={filters.map(([value]) => value)} labels={filters.map(([, label]) => label)} />
        <Select name="orden" label="Orden" value={input.query.orden || 'nombre'} options={['nombre', 'pendientes', 'conflictos', 'fuente', 'estado']} labels={['Nombre', 'Pendientes', 'Conflictos', 'Fuente', 'Estado']} />
        <Select name="dir" label="Dirección" value={input.query.dir || 'asc'} options={['asc', 'desc']} labels={['Ascendente', 'Descendente']} />
        <button className="rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground" type="submit">Aplicar</button>
        <Link className="rounded-md border border-border px-3 py-2 text-center text-sm" href={href('revision', { vista: input.query.vista || undefined })}>Limpiar filtros</Link>
      </form>
      {input.query.vista === 'atributos' ? (
        <AttributeTable rows={input.attributeRows.rows} total={input.attributeRows.total} query={input.query} />
      ) : (
        <ReviewSheet products={input.products.rows} total={input.products.total} page={page} pages={pages} query={input.query} />
      )}
    </div>
  );
}

function AttributeTable({ rows, total, query }: { rows: StoredProposal[]; total: number; query: Record<string, string> }) {
  const page = Math.max(1, Number(query.pagina ?? '1') || 1);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Vista secundaria. {formatSpanishCount(total)} atributos históricos coinciden con el filtro.</p>
      <form action={reviewIntelligenceAction} className="space-y-2">
        <input type="hidden" name="apartado" value="revision" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>{['', 'Producto', 'Atributo', 'Propuesta', 'Método', 'Estado', 'Protección'].map((label) => <th key={label} className="px-2 py-2">{label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const allowed = reviewAllowed({
                  value: row.proposedValue,
                  applicability: attributeApplicability({ attribute: row.attribute, value: row.proposedValue, family: null }),
                  method: row.method,
                  protected: row.protected,
                  discrepancy: row.discrepancy,
                });
                return (
                  <tr key={row.id} className="border-t border-border">
                    <td className="px-2 py-2">{allowed ? <input type="checkbox" name="ids" value={row.id} aria-label={`Seleccionar ${attributeLabel(row.attribute)}`} /> : null}</td>
                    <td className="px-2 py-2">{row.originalName ?? 'Sin nombre'}</td>
                    <td className="px-2 py-2">{attributeLabel(row.attribute)}</td>
                    <td className="px-2 py-2">{row.proposedValue ?? 'Sin propuesta'}</td>
                    <td className="px-2 py-2">{methodLabel(row.method, row.evidence)}</td>
                    <td className="px-2 py-2">{statusLabel(row.validationStatus)}</td>
                    <td className="px-2 py-2">{protectionText(row)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <label className="flex gap-2 text-sm">
          <input type="checkbox" name="confirmar" value="si" />
          Confirmo la revisión de los atributos seleccionados.
        </label>
        <div className="flex gap-2">
          <button name="decision" value="accepted" className="rounded-md border border-border px-3 py-1 text-sm" type="submit">Aceptar selección</button>
          <button name="decision" value="rejected" className="rounded-md border border-border px-3 py-1 text-sm" type="submit">Rechazar selección</button>
        </div>
      </form>
      <div className="flex gap-3 text-sm">
        {page > 1 ? <Link className="underline" href={href('revision', { ...query, vista: 'atributos', pagina: String(page - 1) })}>Anterior</Link> : null}
        <span>Página {formatSpanishCount(page)}</span>
        {rows.length === 25 ? <Link className="underline" href={href('revision', { ...query, vista: 'atributos', pagina: String(page + 1) })}>Siguiente</Link> : null}
      </div>
    </div>
  );
}

export function DictionaryView({ rows }: { rows: DictionaryEntry[] }) {
  const groups = [
    ['brand', 'Marcas'],
    ['abbreviation', 'Abreviaturas'],
    ['classification', 'Reglas de clasificación'],
  ] as const;
  const corrections = rows.filter((row) => row.kind === 'classification' && (row.evidence ?? '').toLowerCase().includes('humana'));
  return (
    <div className="space-y-4">
      <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Las ocho marcas sintéticas y la corrección SANIX pertenecen al entorno aislado. No se trasladan a staging ni a producción como conocimiento comercial.
      </p>
      {groups.map(([kind, title]) => (
        <DictionaryTable key={kind} title={title} rows={rows.filter((row) => row.kind === kind)} />
      ))}
      <DictionaryTable title="Correcciones humanas" rows={corrections} />
      <section className="rounded-md border border-border p-4 text-sm">
        <h2 className="font-semibold">Propuestas pendientes</h2>
        <p className="mt-2">Las propuestas pendientes permanecen en Revisión de productos. Una propuesta de IA no entra en el diccionario. Solo una aceptación humana de una regla, un diccionario o un dato de origen puede crear una entrada del mismo ámbito.</p>
      </section>
    </div>
  );
}

function DictionaryTable({ title, rows }: { title: string; rows: DictionaryEntry[] }) {
  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>{['Término', 'Valor', 'Procedencia', 'Ámbito', 'Estado', 'Autor', 'Fecha'].map((label) => <th key={label} className="px-2 py-2">{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td className="px-2 py-2 text-muted-foreground" colSpan={7}>Sin entradas.</td></tr>
            ) : rows.map((row) => (
              <tr key={`${row.kind}-${row.term}-${row.scope}`} className="border-t border-border">
                <td className="px-2 py-2">{row.term}</td>
                <td className="px-2 py-2">{row.value ?? row.familyName ?? 'Sin valor'}</td>
                <td className="px-2 py-2">{row.evidence ?? `${originLabel(row.sourceName)} · ${row.sourceName ?? 'Sin fuente'}`}</td>
                <td className="px-2 py-2">{scopeLabel(row.scope)}</td>
                <td className="px-2 py-2">{statusLabel(row.status)}</td>
                <td className="px-2 py-2">No registrado</td>
                <td className="px-2 py-2">{row.createdAt ? new Date(row.createdAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }) : 'Sin fecha'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function EvaluationView({ data }: { data: EvaluationView }) {
  return (
    <div className="space-y-4 text-sm">
      <p className="rounded-md border border-border bg-muted/40 px-3 py-2">Los costes de evaluación no se suman a los trabajos operativos. Un importe distinto de cero se muestra con los decimales necesarios.</p>
      <article className="rounded-md border border-border p-4">
        <h2 className="font-semibold">Evaluación B.1.4.1</h2>
        <p className="mt-2">Simulación local. Cero llamadas externas. Coste medido: {formatEuroAmount(0)}. No usa IA generativa.</p>
      </article>
      <article className="rounded-md border border-border p-4">
        <h2 className="font-semibold">Evaluación real B.1.4.2</h2>
        <p className="mt-2">{formatSpanishCount(data.previous.calls)} llamadas externas. Coste medido: {formatEuroAmount(data.previous.eur)}. Tokens de entrada {formatSpanishCount(data.previous.inputTokens)} y de salida {formatSpanishCount(data.previous.outputTokens)}.</p>
        <p>Esta medición pidió el esquema completo. No se reutiliza como resultado del motor por atributos.</p>
      </article>
      <article className="rounded-md border border-border p-4">
        <h2 className="font-semibold">Evaluación local B.1.4.3</h2>
        <p className="mt-2">Sin llamadas externas. Coste estimado, no medido: {formatEuroAmount(data.localEstimateEur)}.</p>
        <p>{data.localBrandNote}</p>
        <p>Reglas, familia de la regresión: {formatSpanishCount(data.regressionRules.hits)} de {formatSpanishCount(data.regressionRules.labeled)}. Invenciones: {formatSpanishCount(data.regressionRules.inventions)}.</p>
      </article>
      <article className="rounded-md border border-border p-4">
        <h2 className="font-semibold">Evaluación externa definitiva B.1.4.3</h2>
        <p className="mt-2">Commit acf56e0. {formatSpanishCount(data.external.calls)} peticiones. Coste medido: {formatEuroAmount(data.external.eur)} ({data.external.usd.toLocaleString('es-ES', { minimumFractionDigits: 6, maximumFractionDigits: 6 })} USD).</p>
        <p>Tokens de entrada {formatSpanishCount(data.external.inputTokens)} y de salida {formatSpanishCount(data.external.outputTokens)}.</p>
        <p>Atributos protegidos modificados: {formatSpanishCount(data.external.protected)}. Diferencias de caché: {formatSpanishCount(data.external.cacheDifferences)}. Recuperaciones sin nueva llamada: {formatSpanishCount(data.external.callsAvoided)}.</p>
        <p>Familia del híbrido por atributos en la regresión: {formatSpanishCount(data.regressionHybrid.hits)} de {formatSpanishCount(data.regressionHybrid.labeled)}. Invenciones: {formatSpanishCount(data.regressionHybrid.inventions)}.</p>
      </article>
      <article className="rounded-md border border-border p-4">
        <h2 className="font-semibold">Procedencias que no se mezclan</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Reglas: clasificación, formato y cantidad.</li>
          <li>Extracción textual: marca escrita en el nombre.</li>
          <li>Diccionario: solo entradas aceptadas del mismo ámbito.</li>
          <li>IA generativa: propuesta pendiente, nunca aprobación automática.</li>
          <li>Motor híbrido: consulta únicamente atributos pendientes y no protegidos.</li>
          <li>Caché: recupera una respuesta idéntica y no crea otra llamada.</li>
        </ul>
      </article>
    </div>
  );
}

function protectionText(row: StoredProposal): string {
  if (row.validationStatus === 'accepted') return 'Dato validado por una persona';
  if (row.method === 'model') return 'Propuesta pendiente, sin protección de ese valor';
  if (row.protected) return 'Dato protegido frente a IA';
  if (row.proposedValue && ['rule', 'dictionary', 'master', 'original', 'identifier', 'prior'].includes(row.method)) {
    return 'Resuelto por reglas. El trabajo histórico no guardó la marca de protección.';
  }
  return 'Sin dato protegido';
}

function Select({ name, label, value, options, labels }: { name: string; label: string; value?: string; options: string[]; labels?: string[] }) {
  return (
    <label className="text-sm">
      {label}
      <select name={name} defaultValue={value ?? ''} className="mt-1 block w-full rounded-md border border-border px-2 py-1">
        <option value="">Todos</option>
        {options.map((option, index) => (
          <option key={`${option}-${index}`} value={option}>{labels?.[index] ?? option}</option>
        ))}
      </select>
    </label>
  );
}
