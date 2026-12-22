import { readFileSync } from 'node:fs';
import path from 'node:path';

import { previewControlledFile } from '@/lib/catalog/intelligence/controlled-flow';
import { syntheticContext } from '@/lib/catalog/intelligence/synthetic-set';

import {
  DictionaryView,
  EnrichmentTabs,
  EvaluationView,
  JobsView,
  Notice,
  ReviewView,
  SummaryView,
  type Apartado,
  type EvaluationView as EvaluationData,
} from '@/components/catalogo/master/intelligence-views';
import {
  enrichmentSummary,
  listIntelligenceDictionary,
  listIntelligenceJobs,
  listIntelligenceProposals,
  listIntelligenceSources,
  listReviewOptions,
  listReviewProducts,
} from '@/lib/catalog/intelligence/store';

const APARTADO_IDS = new Set<Apartado>(['resumen', 'trabajos', 'revision', 'diccionarios', 'evaluacion']);

export async function IntelligenceSection({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const apartado = one(searchParams.apartado);
  const current: Apartado = APARTADO_IDS.has(apartado as Apartado) ? apartado as Apartado : 'resumen';
  const query = {
    q: one(searchParams.q),
    fuente: one(searchParams.fuente),
    trabajo: one(searchParams.trabajo),
    marca: one(searchParams.marca),
    familia: one(searchParams.familia),
    subfamilia: one(searchParams.subfamilia),
    filtro: one(searchParams.filtro),
    orden: one(searchParams.orden),
    dir: one(searchParams.dir) === 'desc' ? 'desc' : 'asc',
    pagina: one(searchParams.pagina),
    detalle: one(searchParams.detalle),
    vista: one(searchParams.vista),
    trabajoDetalle: one(searchParams.trabajoDetalle),
    fila: one(searchParams.fila),
  };
  const jobs = current === 'resumen' || current === 'trabajos' || current === 'revision'
    ? await listIntelligenceJobs(profileId)
    : [];
  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">Enriquecimiento inteligente</h1>
        <p className="mt-1 text-sm text-muted-foreground">Revisión humana de propuestas sintéticas. La automatización permanece desactivada.</p>
      </header>
      <EnrichmentTabs current={current} />
      <Notice code={one(searchParams.aviso)} />
      {current === 'resumen' ? (
        <SummaryView
          summary={await enrichmentSummary(profileId)}
          jobs={jobs.length}
          preview={previewControlledFile(readFileSync(path.join(process.cwd(), 'docs/catalog/b144/catalogo-sintetico-b144.csv'), 'utf8'), syntheticContext())}
          simulation={one(searchParams.simulacion)}
        />
      ) : null}
      {current === 'trabajos' ? <JobsView jobs={jobs} selected={query.trabajo} /> : null}
      {current === 'revision' ? (
        <ReviewView
          products={await listReviewProducts({
            profileId,
            query: query.q,
            source: query.fuente,
            jobId: query.trabajo,
            brand: query.marca,
            family: query.familia,
            subfamily: query.subfamilia,
            filter: query.filtro,
            sort: query.orden || 'nombre',
            direction: query.dir === 'desc' ? 'desc' : 'asc',
            page: Number(query.pagina || '1'),
          })}
          options={await listReviewOptions(profileId)}
          sources={await listIntelligenceSources(profileId)}
          jobs={jobs}
          query={query}
          attributeRows={query.vista === 'atributos'
            ? await listIntelligenceProposals({
              profileId,
              status: query.filtro === 'aceptados' ? 'accepted' : query.filtro === 'rechazados' ? 'rejected' : query.filtro === 'pendientes' ? 'pending' : '',
              attribute: query.filtro === 'conflictos' ? 'inconsistency' : '',
              query: query.q,
              page: Number(query.pagina || '1'),
              unknown: query.filtro === 'desconocidos' || query.filtro === 'no-aplicables',
            })
            : { total: 0, rows: [] }}
        />
      ) : null}
      {current === 'diccionarios' ? <DictionaryView rows={await listIntelligenceDictionary(profileId)} /> : null}
      {current === 'evaluacion' ? <EvaluationView data={evaluationData()} /> : null}
    </section>
  );
}

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function evaluationData(): EvaluationData {
  const directory = path.join(process.cwd(), 'lib/catalog/intelligence');
  const local = readJson(path.join(directory, 'attribute-evaluation-report.json'));
  const previous = readJson(path.join(directory, 'evaluation-report.json'));
  const external = readJson(path.join(directory, 'attribute-live-report.json'));
  const previousSpend = objectOf(previous.spend);
  const externalSpend = objectOf(external.spend);
  const localEstimate = objectOf(local.estimate);
  const regression = objectOf(objectOf(local.regression).rules);
  const externalRegression = objectOf(objectOf(objectOf(external.sets).regression).attributeHybrid);
  return {
    localBrandNote: 'La cobertura de marca de la evaluación local procede de la extracción textual del nombre, no de una respuesta del modelo.',
    localEstimateEur: numberOf(localEstimate.eur),
    previous: {
      calls: numberOf(previousSpend.calls),
      eur: numberOf(previousSpend.eur),
      inputTokens: numberOf(previousSpend.inputTokens),
      outputTokens: numberOf(previousSpend.outputTokens),
    },
    external: {
      calls: numberOf(externalSpend.calls),
      eur: numberOf(externalSpend.eur),
      usd: numberOf(externalSpend.usd),
      inputTokens: numberOf(externalSpend.inputTokens),
      outputTokens: numberOf(externalSpend.outputTokens),
      protected: numberOf(objectOf(external.protection).changed),
      cacheDifferences: numberOf(external.cacheDifferences),
      callsAvoided: numberOf(external.callsAvoided),
    },
    regressionRules: scoreOf(objectOf(regression.family)),
    regressionHybrid: scoreOf(objectOf(objectOf(externalRegression.scores).family)),
  };
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
}

function objectOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function numberOf(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

function scoreOf(value: Record<string, unknown>): { labeled: number; hits: number; inventions: number } {
  return { labeled: numberOf(value.labeled), hits: numberOf(value.hits), inventions: numberOf(value.inventions) };
}
