import Link from 'next/link';

import { Card } from '@/components/ui/card';
import {
  activityLabel,
  codeRoles,
  formatCatalogDate,
  IMPORT_PAGE_SIZE,
  importStatusLabel,
  reviewPurgeAllowed,
  reviewReasons,
} from '@/lib/catalog/import-session';
import { formatSpanishNumber } from '@/lib/catalog/master-format';
import { sharedMasterAllowed, type UniversalReuseRights, type UniversalSummary } from '@/lib/catalog/universal-import';
import {
  listImportReview,
  type StoredImport,
} from '@/lib/catalog/universal-import-store';
import { ImportCommands } from './import-commands';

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

const FILTERS: { key: string; label: string; summary: keyof UniversalSummary }[] = [
  { key: '', label: 'Filas', summary: 'rows' },
  { key: 'identificador', label: 'Coincidencia de identificador', summary: 'identifierMatches' },
  { key: 'validada', label: 'Identidad validada', summary: 'identityValidated' },
  { key: 'pendiente', label: 'Identidad pendiente de verificar', summary: 'identityPending' },
  { key: 'conflicto', label: 'Conflicto de identidad', summary: 'identityConflicts' },
  { key: 'candidata', label: 'Referencia nueva candidata', summary: 'newCandidates' },
  { key: 'medicamento', label: 'Medicamentos CIMA', summary: 'medicines' },
  { key: 'accesorio', label: 'Efectos y accesorios validados', summary: 'accessories' },
  { key: 'declarada', label: 'Parafarmacia declarada por la fuente', summary: 'declaredParapharmacy' },
  { key: 'duplicada', label: 'Duplicadas', summary: 'duplicates' },
  { key: 'rechazada', label: 'Rechazadas', summary: 'rejected' },
  { key: 'clasificacion', label: 'Pendientes de clasificación', summary: 'pendingClassification' },
];

function hrefFor(
  session: StoredImport,
  decision: string,
  query: string,
  sort: string,
  direction: string,
  page: number
): string {
  const params = new URLSearchParams({
    seccion: 'sincronizacion',
    importacion: session.id,
    orden_fila: sort,
    sentido_fila: direction,
  });
  if (decision) params.set('decision', decision);
  if (query) params.set('q', query);
  if (page > 1) params.set('pagina', String(page));
  return `/catalogo?${params.toString()}`;
}

export async function ImportResults({
  profileId,
  session,
  decision,
  query,
  sort,
  direction,
  page,
}: {
  profileId: string;
  session: StoredImport;
  decision: string;
  query: string;
  sort: string;
  direction: 'asc' | 'desc';
  page: number;
}) {
  const review = await listImportReview({
    profileId,
    importId: session.id,
    decision,
    query,
    sort,
    direction,
    page,
  });
  const pages = Math.max(1, Math.ceil(review.total / IMPORT_PAGE_SIZE));
  const current = Math.min(page, pages);
  const rightsAllow = sharedMasterAllowed(session.reuseRights as UniversalReuseRights);
  const canMutate = session.status === 'validated' || session.status === 'analyzed' || session.status === 'error';
  const summary = session.summary;
  return (
    <Card className="space-y-4 p-4" id="resultados">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">{session.sourceName}</h2>
          <p className="text-sm text-muted-foreground">
            {importStatusLabel(session.status, session.reuseRights)}. {session.fileName}. Catálogo de {formatCatalogDate(session.catalogOn, session.catalogPrecision)}.
          </p>
        </div>
        <Link className="text-sm underline" href="/catalogo?seccion=sincronizacion">Volver al historial</Link>
      </div>
      {rightsAllow ? null : (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
          Los derechos de reutilización siguen sin acreditarse. Ninguna fila entra en el maestro compartido ni se publica.
        </p>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {FILTERS.map((filter) => (
          <Link
            key={filter.label}
            href={hrefFor(session, filter.key, query, sort, direction, 1)}
            className={`min-w-0 rounded-md border px-3 py-2 ${decision === filter.key ? 'border-primary bg-primary/5' : 'border-border'}`}
          >
            <div className="text-sm leading-5 text-muted-foreground">{filter.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{formatSpanishNumber(summary[filter.summary] ?? 0)}</div>
          </Link>
        ))}
      </div>
      <form className="flex flex-wrap gap-2" action="/catalogo">
        <input type="hidden" name="seccion" value="sincronizacion" />
        <input type="hidden" name="importacion" value={session.id} />
        {decision ? <input type="hidden" name="decision" value={decision} /> : null}
        <input
          className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
          name="q"
          defaultValue={query}
          placeholder="Buscar por nombre, código original o referencia"
          aria-label="Buscar en los resultados"
        />
        <button className="rounded-md border border-border px-3 py-2 text-sm" type="submit">Buscar</button>
      </form>
      <p className="text-sm text-muted-foreground">{formatSpanishNumber(review.total)} referencias en esta vista.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="px-2 py-2"><Link href={hrefFor(session, decision, query, 'fila', sort === 'fila' && direction === 'asc' ? 'desc' : 'asc', 1)}>Fila</Link></th>
              <th className="px-2 py-2"><Link href={hrefFor(session, decision, query, 'decision', sort === 'decision' && direction === 'asc' ? 'desc' : 'asc', 1)}>Decisión</Link></th>
              <th className="px-2 py-2">Código original</th>
              <th className="px-2 py-2"><Link href={hrefFor(session, decision, query, 'codigo', sort === 'codigo' && direction === 'asc' ? 'desc' : 'asc', 1)}>CN candidato</Link></th>
              <th className="px-2 py-2">CN verificado</th>
              <th className="px-2 py-2">Referencia del proveedor</th>
              <th className="px-2 py-2"><Link href={hrefFor(session, decision, query, 'nombre', sort === 'nombre' && direction === 'asc' ? 'desc' : 'asc', 1)}>Archivo</Link></th>
              <th className="px-2 py-2">Maestro</th>
              <th className="px-2 py-2">Motivos</th>
            </tr>
          </thead>
          <tbody>
            {review.rows.map((row) => {
              const codes = codeRoles(row);
              const reasons = reviewReasons(row);
              const compared = row.decision === 'identity_conflict' || row.decision === 'conflict' || row.decision === 'identity_pending';
              return (
                <tr key={row.rowIndex} className="border-t border-border align-top">
                  <td className="px-2 py-2 tabular-nums">{formatSpanishNumber(row.rowIndex)}</td>
                  <td className="px-2 py-2">{DECISION_LABEL[row.decision] ?? row.decision}</td>
                  <td className="px-2 py-2">{codes.original}</td>
                  <td className="px-2 py-2">{codes.candidate}</td>
                  <td className="px-2 py-2">{codes.verified}</td>
                  <td className="px-2 py-2">{codes.supplier}</td>
                  <td className="px-2 py-2">
                    <p>{row.name || 'Sin nombre'}</p>
                    {row.laboratory ? <p className="text-muted-foreground">{row.laboratory}</p> : null}
                  </td>
                  <td className="px-2 py-2">
                    {compared && row.officialName ? (
                      <>
                        <p>{row.officialName}</p>
                        <p className="text-muted-foreground">
                          {[row.officialClass, row.officialCn ? `CN ${row.officialCn}` : '', row.officialLaboratory].filter(Boolean).join(' · ')}
                        </p>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Sin correspondencia en el maestro</span>
                    )}
                  </td>
                  <td className="px-2 py-2">{reasons.join(' ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {current > 1 ? <Link href={hrefFor(session, decision, query, sort, direction, current - 1)}>Anterior</Link> : <span className="text-muted-foreground">Anterior</span>}
        <span>Página {formatSpanishNumber(current)} de {formatSpanishNumber(pages)}</span>
        {current < pages ? <Link href={hrefFor(session, decision, query, sort, direction, current + 1)}>Siguiente</Link> : <span className="text-muted-foreground">Siguiente</span>}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <a className="underline" href={`/catalogo/importaciones/${session.id}/informe?formato=csv`}>Descargar informe CSV</a>
        <a className="underline" href={`/catalogo/importaciones/${session.id}/informe?formato=xlsx`}>Descargar informe XLSX</a>
        {canMutate ? (
          <Link className="underline" href={`/catalogo?seccion=sincronizacion&asistente=importar&importacion=${session.id}&registrar=continued`}>Continuar sesión</Link>
        ) : null}
      </div>
      <ImportCommands
        importId={session.id}
        canFinish={session.status === 'validated'}
        canCancel={canMutate}
        canPurge={reviewPurgeAllowed(session)}
      />
      <div id="actividad" className="space-y-2">
        <h3 className="text-sm font-medium">Historial de actividad</h3>
        {(Array.isArray(session.activity) ? session.activity : []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay actividad registrada en esta sesión.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {(Array.isArray(session.activity) ? session.activity : []).map((event, index) => (
              <li key={`${event.at}-${event.action}-${index}`}>{event.at}. {activityLabel(event.action)}. {event.actor}.</li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
