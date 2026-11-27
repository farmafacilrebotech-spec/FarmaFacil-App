import Link from 'next/link';

import {
  cancelIntelligenceAction,
  reviewIntelligenceAction,
  runSyntheticIntelligenceAction,
  setIntelligenceAutoAction,
} from '@/app/(app)/catalogo/inteligencia-acciones';
import {
  costSnapshot,
  intelligenceSettings,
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
  const [jobs, proposals, dictionary, costs, settings] = await Promise.all([
    listIntelligenceJobs(profileId),
    listIntelligenceProposals({ profileId, status, attribute, query, page }),
    listIntelligenceDictionary(profileId),
    costSnapshot(profileId),
    intelligenceSettings(profileId),
  ]);
  const pages = Math.max(1, Math.ceil(proposals.total / 25));
  const aviso = one(searchParams.aviso);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Enriquecimiento inteligente</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          El motor simulado propone familia, formato y marca a partir de reglas y diccionarios. No llama a un proveedor externo y no modifica el maestro, CIMA, precios ni stock.
        </p>
        {aviso === 'sintetica' ? <p className="mt-2 text-sm">La prueba sintética ha quedado registrada. El maestro no ha cambiado.</p> : null}
        {aviso && aviso !== 'sintetica' ? <p className="mt-2 text-sm">{aviso}</p> : null}
      </div>

      <form action={runSyntheticIntelligenceAction} className="flex flex-wrap items-end gap-3 rounded-md border border-border p-3">
        <label className="text-sm">
          Presupuesto máximo (céntimos)
          <input name="presupuesto" type="number" min={1} defaultValue={100} required className="mt-1 block w-32 rounded-md border border-border px-2 py-1" />
        </label>
        <button type="submit" className="rounded-md bg-foreground px-3 py-2 text-sm text-background">Ejecutar la prueba sintética</button>
      </form>

      <form action={setIntelligenceAutoAction} className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="auto" value="1" defaultChecked={settings.autoOnAuthorized} />
          Procesamiento automático en futuras importaciones autorizadas
        </label>
        <button type="submit" className="rounded-md border border-border px-3 py-1">Guardar preferencia</button>
        <span className="text-muted-foreground">En esta fase la ejecución sigue pidiendo confirmación.</span>
      </form>

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Trabajos" value={String(costs.jobs)} />
        <Metric label="Tokens medidos" value={`${costs.promptTokens} / ${costs.completionTokens}`} />
        <Metric label="Coste medido / estimado" value={`${costs.spentCents} cént. / ${Number(costs.estimatedCents).toFixed(2)} cént.`} />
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
      </form>

      <form action={reviewIntelligenceAction} className="space-y-3">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-2"> </th>
                <th className="py-2 pr-2">Original</th>
                <th className="py-2 pr-2">Propuesta</th>
                <th className="py-2 pr-2">Método</th>
                <th className="py-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {proposals.rows.map((row) => (
                <tr key={row.id} className="border-b border-border align-top">
                  <td className="py-2 pr-2"><input type="checkbox" name="ids" value={row.id} aria-label={`Seleccionar ${row.originalName ?? ''}`} /></td>
                  <td className="py-2 pr-2">{row.originalName}<div className="text-muted-foreground">{ATTRIBUTES[row.attribute] ?? row.attribute}</div></td>
                  <td className="py-2 pr-2">{row.proposedValue ?? 'Sin dato'}<div className="text-muted-foreground">{row.evidence}</div></td>
                  <td className="py-2 pr-2">{row.method}</td>
                  <td className="py-2">{row.validationStatus}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="decision" value="accepted" className="rounded-md bg-foreground px-3 py-2 text-sm text-background">Aceptar seleccionadas</button>
          <button type="submit" name="decision" value="rejected" className="rounded-md border border-border px-3 py-2 text-sm">Rechazar seleccionadas</button>
        </div>
      </form>

      <p className="text-sm text-muted-foreground">
        {proposals.total} propuestas. Página {page} de {pages}.
        {page > 1 ? <Link className="ml-2 underline" href={pageHref(page - 1, query, status, attribute)}>Anterior</Link> : null}
        {page < pages ? <Link className="ml-2 underline" href={pageHref(page + 1, query, status, attribute)}>Siguiente</Link> : null}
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

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function pageHref(page: number, query: string, status: string, attribute: string): string {
  const params = new URLSearchParams({ seccion: 'enriquecimiento', pagina: String(page) });
  if (query) params.set('q', query);
  if (status) params.set('estado', status);
  if (attribute) params.set('atributo', attribute);
  return `/catalogo?${params.toString()}`;
}
