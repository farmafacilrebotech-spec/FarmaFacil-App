import fs from 'node:fs';
import path from 'node:path';

import Link from 'next/link';

import {
  cancelIntelligenceAction,
  reviewIntelligenceAction,
  runSyntheticIntelligenceAction,
} from '@/app/(app)/catalogo/inteligencia-acciones';
import {
  costSnapshot,
  intelligenceOverview,
  listIntelligenceDictionary,
  listIntelligenceJobs,
  listIntelligenceProposals,
} from '@/lib/catalog/intelligence/store';

const ATTRIBUTES: Record<string, string> = {
  normalizedName: 'Nombre',
  brand: 'Marca',
  manufacturer: 'Fabricante',
  format: 'Formato',
  quantity: 'Cantidad',
  unit: 'Unidad',
  family: 'Familia',
  subfamily: 'Subfamilia',
  genericType: 'Tipo genérico',
  pack: 'Pack',
  abbreviation: 'Abreviatura',
  inconsistency: 'Incoherencia',
};

export async function IntelligenceSection({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const status = one(searchParams.estado);
  const attribute = one(searchParams.atributo);
  const query = one(searchParams.q);
  const page = Math.max(1, Number(one(searchParams.pagina)) || 1);
  const unknown = one(searchParams.desconocido) === 'si';
  const [jobs, proposals, dictionary, costs, overview] = await Promise.all([
    listIntelligenceJobs(profileId),
    listIntelligenceProposals({ profileId, status, attribute, query, page, unknown }),
    listIntelligenceDictionary(profileId),
    costSnapshot(profileId),
    intelligenceOverview(profileId),
  ]);
  const pages = Math.max(1, Math.ceil(proposals.total / 25));
  const aviso = one(searchParams.aviso);
  const live = readLiveReport();

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Enriquecimiento inteligente</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Las propuestas automáticas y las de IA no son datos verificados del maestro. El servicio de IA del catálogo permanece desactivado fuera de la evaluación autorizada. Los resultados de abajo son experimentales y no alimentan los diccionarios.
        </p>
        {aviso === 'sintetica' ? <p className="mt-2 text-sm">La prueba sintética ha quedado registrada. El maestro no ha cambiado.</p> : null}
        {aviso && aviso !== 'sintetica' ? <p className="mt-2 text-sm">{aviso}</p> : null}
      </div>

      <LiveEvaluation report={live} />
      <AttributeEvaluation report={readAttributeReport()} />
      <LiveAttributeEvaluation report={readAttributeLiveReport()} />
      <section className="rounded-md border border-border p-3 text-sm">
        <h3 className="font-medium">Flujo automático preparado y desactivado</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Recuperar productos conocidos.</li>
          <li>Aplicar reglas y diccionarios.</li>
          <li>Identificar atributos pendientes y agruparlos en una petición.</li>
          <li>Registrar propuestas de IA sin modificar datos protegidos.</li>
          <li>Revisar excepciones atributo a atributo.</li>
          <li>Pausar, reanudar o cancelar el trabajo.</li>
          <li>Detener el consumo al llegar al presupuesto máximo.</li>
        </ol>
        <p className="mt-2 text-muted-foreground">La ejecución automática permanece desactivada hasta una autorización expresa.</p>
      </section>

      <form action={runSyntheticIntelligenceAction} className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
        <label className="text-sm">
          Presupuesto máximo (céntimos)
          <input name="presupuesto" type="number" min={1} defaultValue={100} required className="mt-1 block w-32 rounded-md border border-border px-2 py-1" />
        </label>
        <button type="submit" className="rounded-md bg-foreground px-3 py-2 text-sm text-background">Ejecutar la prueba sintética</button>
      </form>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="auto" value="1" defaultChecked={false} disabled />
          Procesamiento automático en futuras importaciones autorizadas
        </label>
        <span className="text-muted-foreground">La casilla no puede activar el motor. Hace falta una autorización expresa.</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Trabajos" value={String(costs.jobs)} />
        <Metric label="Tokens medidos" value={`${costs.promptTokens} / ${costs.completionTokens}`} />
        <Metric label="Coste medido / estimado" value={`${costs.spentCents} cént. / ${Number(costs.estimatedCents).toFixed(2)} cént.`} />
        <Metric label="Recuperadas de caché" value={String(overview.cache)} />
        <Metric label="Propuestas de IA" value={String(overview.model)} />
        <Metric label="Atributos desconocidos" value={String(overview.unknown)} />
        <Metric label="Pendientes de revisión" value={String(overview.pending)} />
        <Metric label="Correcciones humanas" value={`${overview.accepted} aceptadas, ${overview.rejected} rechazadas`} />
        <Metric label="Trabajos con error" value={String(overview.errors)} />
      </div>

      <div>
        <h3 className="font-medium">Trabajos</h3>
        <ul className="mt-2 space-y-2 text-sm">
          {jobs.length === 0 ? <li>No hay trabajos.</li> : null}
          {jobs.map((job) => (
            <li key={job.id} className="rounded-md border border-border p-3">
              <p>{job.sourceName} · {job.status} · {job.processedRows}/{job.totalRows}</p>
              <p className="text-muted-foreground">Presupuesto {job.budgetCents} céntimos. Gasto medido {job.spentCents} céntimos. Estimación {Number(job.estimatedCents).toFixed(2)} céntimos. Tokens {job.promptTokens}/{job.completionTokens}.</p>
              {job.status === 'queued' || job.status === 'running' || job.status === 'error' ? (
                <form action={cancelIntelligenceAction} className="mt-2">
                  <input type="hidden" name="job" value={job.id} />
                  <button type="submit" className="rounded-md border border-border px-2 py-1">Cancelar</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <form className="flex flex-wrap gap-2" method="get">
        <input type="hidden" name="seccion" value="enriquecimiento" />
        <input name="q" defaultValue={query} placeholder="Buscar" className="rounded-md border border-border px-2 py-1 text-sm" />
        <select name="estado" defaultValue={status} className="rounded-md border border-border px-2 py-1 text-sm">
          <option value="">Todos los estados</option>
          <option value="pending">Pendientes</option>
          <option value="accepted">Aceptadas</option>
          <option value="rejected">Rechazadas</option>
        </select>
        <select name="atributo" defaultValue={attribute} className="rounded-md border border-border px-2 py-1 text-sm">
          <option value="">Todos los atributos</option>
          {Object.entries(ATTRIBUTES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <button type="submit" className="rounded-md border border-border px-3 py-1 text-sm">Filtrar</button>
        <Link className="rounded-md border border-border px-3 py-1 text-sm" href="/catalogo?seccion=enriquecimiento&desconocido=si">Atributos desconocidos</Link>
      </form>

      <form action={reviewIntelligenceAction} className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-2"> </th>
                <th className="py-2 pr-2">Original</th>
                <th className="py-2 pr-2">Protegido</th>
                <th className="py-2 pr-2">Propuesta</th>
                <th className="py-2 pr-2">Método</th>
                <th className="py-2 pr-2">Evidencia</th>
                <th className="py-2 pr-2">Validación</th>
                <th className="py-2 pr-2">Abstención</th>
                <th className="py-2 pr-2">Conflicto</th>
                <th className="py-2">Confianza</th>
              </tr>
            </thead>
            <tbody>
              {proposals.rows.map((row) => (
                <tr key={row.id} className="border-b border-border align-top">
                  <td className="py-2 pr-2"><input type="checkbox" name="ids" value={row.id} aria-label={`Seleccionar ${row.originalName ?? ''}`} /></td>
                  <td className="py-2 pr-2">{row.originalName}<div className="text-muted-foreground">{ATTRIBUTES[row.attribute] ?? row.attribute}</div></td>
                  <td className="py-2 pr-2">{row.protected ? row.proposedValue ?? 'Sin dato' : 'No'}</td>
                  <td className="py-2 pr-2">{row.proposedValue ?? 'Sin dato'}</td>
                  <td className="py-2 pr-2">{methodLabel(row.method, row.evidence)}</td>
                  <td className="py-2 pr-2">{row.evidence ?? 'Sin dato'}</td>
                  <td className="py-2 pr-2">{natureOf(row.method, row.validationStatus, row.proposedValue)}</td>
                  <td className="py-2 pr-2">{row.abstentionReason ?? 'No'}</td>
                  <td className="py-2 pr-2">{row.discrepancy ?? 'No'}</td>
                  <td className="py-2">{row.confidence == null ? 'Sin dato' : row.confidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="decision" value="accepted" className="rounded-md bg-foreground px-3 py-2 text-sm text-background">Aceptar atributos seleccionados</button>
          <button type="submit" name="decision" value="rejected" className="rounded-md border border-border px-3 py-2 text-sm">Rechazar atributos seleccionados</button>
          <span className="text-sm text-muted-foreground">El lote no se aprueba por la confianza declarada. Una propuesta de IA no entra en el diccionario global.</span>
        </div>
      </form>

      <p className="text-sm text-muted-foreground">
        {proposals.total} propuestas. Página {page} de {pages}.
        {page > 1 ? <Link className="ml-2 underline" href={pageHref(page - 1, query, status, attribute, unknown)}>Anterior</Link> : null}
        {page < pages ? <Link className="ml-2 underline" href={pageHref(page + 1, query, status, attribute, unknown)}>Siguiente</Link> : null}
      </p>

      <div>
        <h3 className="font-medium">Diccionarios y reglas</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {dictionary.map((entry) => (
            <li key={`${entry.kind}-${entry.term}-${entry.status}`}>{entry.kind} · {entry.scope} · {entry.term} → {entry.value ?? entry.familyName} · {entry.status}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function readLiveReport(): LiveReport | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/catalog/intelligence/evaluation-report.json'), 'utf8')) as LiveReport;
  } catch {
    return null;
  }
}

function LiveEvaluation({ report }: { report: LiveReport | null }) {
  if (!report) return null;
  const fields = ['family', 'subfamily', 'brand', 'format', 'quantity', 'normalizedName'] as const;
  const labels: Record<(typeof fields)[number], string> = {
    family: 'Familia',
    subfamily: 'Subfamilia',
    brand: 'Marca',
    format: 'Formato',
    quantity: 'Cantidad',
    normalizedName: 'Nombre',
  };
  const strategies = [
    ['Reglas', report.strategies.rules],
    ['Solo IA', report.strategies.model],
    ['Híbrido', report.strategies.hybrid],
    ['Caché', report.strategies.cache],
  ] as const;
  return (
    <div className="space-y-3 rounded-md border border-border p-3 text-sm">
      <h3 className="font-medium">Evaluación real con gpt-6-luna</h3>
      <p>{report.status === 'completed' ? 'Evaluación completada. Las propuestas siguen pendientes de revisión humana.' : report.stopReason}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Modelo" value={report.modelListed ? 'gpt-6-luna' : 'No listado'} />
        <Metric label="Coste real" value={`${report.spend.eur} euros`} />
        <Metric label="Llamadas" value={String(report.spend.calls)} />
        <Metric label="Tokens entrada / salida" value={`${report.spend.inputTokens} / ${report.spend.outputTokens}`} />
        <Metric label="Tokens de razonamiento" value={String(report.spend.reasoningTokens)} />
        <Metric label="Muestra de 20" value={report.pilotOk ? 'Satisfactoria' : 'Detenida'} />
        <Metric label="Tiempo de IA" value={`${Math.round(report.elapsedMs.model / 1000)} s`} />
        <Metric label="Diferencias de caché" value={String(report.cacheDifferences)} />
        <Metric label="Recuperaciones de caché" value={String(report.callsAvoided)} />
      </div>
      <table className="w-full text-left">
        <thead>
          <tr className="text-muted-foreground">
            <th className="py-1 pr-3 font-medium">Campo</th>
            {strategies.map(([label]) => <th key={label} className="py-1 pr-3 font-medium">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => (
            <tr key={field}>
              <td className="py-1 pr-3">{labels[field]}</td>
              {strategies.map(([label, scores]) => {
                const score = scores[field];
                const accuracy = score.labeled === 0 ? '—' : `${Math.round((score.hits / score.labeled) * 1000) / 10} %`;
                return <td key={label} className="py-1 pr-3 tabular-nums">{score.hits}/{score.labeled} · {accuracy}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ExampleList title="Aciertos" items={report.examples.hits} />
      <ExampleList title="Errores" items={report.examples.errors} />
      <ExampleList title="Abstenciones" items={report.examples.abstentions} />
    </div>
  );
}

function ExampleList({ title, items }: { title: string; items: LiveExample[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="font-medium">{title}</h4>
      <ul className="mt-1 space-y-1">
        {items.map((item) => (
          <li key={`${title}-${item.attribute}-${item.name}`}>
            {item.attribute}: {item.name}. Esperado {item.expected ?? 'vacío'}. Propuesto {item.actual ?? 'vacío'}.
          </li>
        ))}
      </ul>
    </div>
  );
}

type LiveExample = { name: string; attribute: string; expected: string | null; actual: string | null };

type LiveScore = { hits: number; labeled: number };

type LiveReport = {
  status: 'completed' | 'stopped';
  stopReason: string | null;
  modelListed: boolean;
  pilotOk: boolean;
  spend: { eur: number; calls: number; inputTokens: number; outputTokens: number; reasoningTokens: number };
  elapsedMs: { model: number };
  cacheDifferences: number;
  callsAvoided: number;
  examples: { hits: LiveExample[]; errors: LiveExample[]; abstentions: LiveExample[] };
  strategies: Record<'rules' | 'model' | 'hybrid' | 'cache', Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity' | 'normalizedName', LiveScore>>;
};

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function AttributeEvaluation({ report }: { report: AttributeReport | null }) {
  if (!report) return null;
  const fields = ['family', 'subfamily', 'brand', 'format', 'quantity'] as const;
  const labels = { family: 'Familia', subfamily: 'Subfamilia', brand: 'Marca', format: 'Formato', quantity: 'Cantidad' };
  return (
    <div className="space-y-3 rounded-md border border-border p-3 text-sm">
      <h3 className="font-medium">Comparación local del híbrido por atributos</h3>
      <p>Estas cifras son locales. La marca de la regresión sale del texto del nombre, no de una respuesta del modelo ni de un diccionario de evaluación.</p>
      {[report.regression, report.additional].map((comparison) => (
        <div key={comparison.set}>
          <h4 className="font-medium">{comparison.set} · {comparison.count} referencias · {comparison.groupedCalls} peticiones agrupadas</h4>
          <table className="mt-1 w-full text-left">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Campo</th>
                <th className="py-1 pr-3 font-medium">Reglas</th>
                <th className="py-1 pr-3 font-medium">Híbrido anterior</th>
                <th className="py-1 pr-3 font-medium">Híbrido por atributos</th>
              </tr>
            </thead>
            <tbody>
              {fields.map((field) => (
                <tr key={field}>
                  <td className="py-1 pr-3">{labels[field]}</td>
                  <td className="py-1 pr-3 tabular-nums">{comparison.rules[field].hits}/{comparison.rules[field].labeled}</td>
                  <td className="py-1 pr-3 tabular-nums">{comparison.previousHybrid[field].hits}/{comparison.previousHybrid[field].labeled}</td>
                  <td className="py-1 pr-3 tabular-nums">{comparison.attributeHybrid[field].hits}/{comparison.attributeHybrid[field].labeled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <p>Esta tabla no usa respuestas del modelo. La evaluación autorizada, cuando existe, aparece debajo y no aprueba propuestas por su confianza.</p>
    </div>
  );
}

function LiveAttributeEvaluation({ report }: { report: AttributeLiveReport | null }) {
  if (!report) return null;
  const fields = ['family', 'subfamily', 'brand', 'format', 'quantity'] as const;
  const labels = { family: 'Familia', subfamily: 'Subfamilia', brand: 'Marca', format: 'Formato', quantity: 'Cantidad' };
  const strategies = [
    ['Reglas', 'rules'],
    ['Híbrido anterior', 'previousHybrid'],
    ['Híbrido por atributos', 'attributeHybrid'],
    ['Caché', 'cache'],
  ] as const;
  return (
    <div className="space-y-3 rounded-md border border-border p-3 text-sm">
      <h3 className="font-medium">Evaluación real con gpt-6-luna, por atributos</h3>
      <p>
        {report.status === 'completed'
          ? 'Evaluación completada. Las propuestas siguen pendientes de revisión humana y no entran en el diccionario ni en el maestro.'
          : report.stopReason}
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Modelo" value={report.modelListed ? 'gpt-6-luna' : 'No listado'} />
        <Metric label="Coste real" value={`${report.spend.eur} euros`} />
        <Metric label="Llamadas" value={String(report.spend.calls)} />
        <Metric label="Tokens entrada / salida" value={`${report.spend.inputTokens} / ${report.spend.outputTokens}`} />
        <Metric label="Muestra de 5" value={report.pilotOk ? 'Satisfactoria' : 'Detenida'} />
        <Metric label="Atributos protegidos modificados" value={String(report.protection.changed)} />
        <Metric label="Diferencias de caché" value={String(report.cacheDifferences)} />
        <Metric label="Recuperaciones de caché" value={String(report.callsAvoided)} />
        <Metric label="Tiempo de IA" value={`${Math.round(report.elapsedMs.model / 1000)} s`} />
      </div>
      {(['regression', 'additional'] as const).map((set) => (
        <div key={set}>
          <h4 className="font-medium">{set === 'regression' ? 'Regresión' : 'Conjunto adicional'} · {report.sets[set].count} referencias</h4>
          <table className="mt-1 w-full text-left">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Campo</th>
                {strategies.map(([label]) => <th key={label} className="py-1 pr-3 font-medium">{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {fields.map((field) => (
                <tr key={field}>
                  <td className="py-1 pr-3">{labels[field]}</td>
                  {strategies.map(([label, strategy]) => {
                    const score = report.sets[set][strategy].scores[field];
                    return <td key={label} className="py-1 pr-3 tabular-nums">{score.hits}/{score.labeled}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function readAttributeLiveReport(): AttributeLiveReport | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/catalog/intelligence/attribute-live-report.json'), 'utf8')) as AttributeLiveReport;
  } catch {
    return null;
  }
}

type AttributeLiveScore = { hits: number; labeled: number };

type AttributeLiveReport = {
  status: 'completed' | 'stopped';
  stopReason: string | null;
  modelListed: boolean;
  pilotOk: boolean;
  spend: { eur: number; calls: number; inputTokens: number; outputTokens: number };
  protection: { changed: number };
  cacheDifferences: number;
  callsAvoided: number;
  elapsedMs: { model: number };
  sets: Record<'regression' | 'additional', {
    count: number;
    rules: { scores: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeLiveScore> };
    previousHybrid: { scores: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeLiveScore> };
    attributeHybrid: { scores: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeLiveScore> };
    cache: { scores: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeLiveScore> };
  }>;
};

function readAttributeReport(): AttributeReport | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'lib/catalog/intelligence/attribute-evaluation-report.json'), 'utf8')) as AttributeReport;
  } catch {
    return null;
  }
}

type AttributeScore = { hits: number; labeled: number };

type AttributeComparison = {
  set: string;
  count: number;
  groupedCalls: number;
  rules: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeScore>;
  previousHybrid: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeScore>;
  attributeHybrid: Record<'family' | 'subfamily' | 'brand' | 'format' | 'quantity', AttributeScore>;
};

type AttributeReport = {
  regression: AttributeComparison;
  additional: AttributeComparison;
  estimate: { calls: number; eur: number; priorUsd: number };
  requestedBudgetEur: number;
};

function methodLabel(method: string, evidence: string | null): string {
  if (method === 'rule' && evidence?.includes('aparece escrita')) return 'Marca literal';
  if (method === 'dictionary') return 'Diccionario autorizado';
  if (method === 'model') return 'Inferida por IA';
  if (method === 'master') return 'Dato oficial';
  if (method === 'original') return 'Dato de origen';
  if (method === 'rule' && evidence?.includes('Fabricante declarado')) return 'Fabricante inferido del texto';
  if (method === 'rule') return 'Regla';
  if (method === 'prior') return 'Caché';
  if (method === 'abstain') return 'Desconocido';
  return method;
}

function natureOf(method: string, status: string, value: string | null): string {
  if (status === 'accepted') return 'Aceptada en revisión humana. No es un dato del maestro.';
  if (status === 'rejected') return 'Rechazada en revisión humana.';
  if (method === 'model') return 'Propuesta de IA, no verificada.';
  if (method === 'prior') return 'Recuperada de caché. No es un dato del maestro.';
  if (!value) return 'Atributo desconocido.';
  return 'Propuesta automática, no verificada.';
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function pageHref(page: number, query: string, status: string, attribute: string, unknown: boolean): string {
  const params = new URLSearchParams({ seccion: 'enriquecimiento', pagina: String(page) });
  if (query) params.set('q', query);
  if (status) params.set('estado', status);
  if (attribute) params.set('atributo', attribute);
  if (unknown) params.set('desconocido', 'si');
  return `/catalogo?${params.toString()}`;
}
