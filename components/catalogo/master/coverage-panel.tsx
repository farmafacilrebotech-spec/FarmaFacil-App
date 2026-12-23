import { Card } from '@/components/ui/card';
import { auditCatalogAiActivation } from '@/lib/catalog/ai-activation';
import { loadCoverageBoard } from '@/lib/catalog/coverage-admin';
import { formatSpanishNumber } from '@/lib/catalog/master-format';
import { searchReferences } from '@/lib/catalog/master-admin';
import { CoverageActions } from '@/components/catalogo/master/coverage-actions';

export async function CoveragePanel({ profileId }: { profileId: string }) {
  const [board, sample] = await Promise.all([
    loadCoverageBoard(profileId),
    searchReferences(profileId, { query: '', page: 1, pageSize: 12 }),
  ]);
  const ai = auditCatalogAiActivation();
  const cards = [
    ['Total de referencias', board.total],
    ['Fotografía real autorizada', board.authorizedPhoto],
    ['Fotografía pendiente de autorización', board.pendingPhoto],
    ['Imagen genérica', board.genericImage],
    ['Sin imagen disponible', board.noImage],
    ['Sin descripción', board.withoutDescription],
    ['Sin categoría', board.withoutCategory],
    ['Sin CN', board.withoutCn],
    ['Pendientes de revisión', board.pendingReview],
    ['Fichas completas', board.completeSheets],
  ] as const;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Seguimiento del Maestro. El PVPR del fabricante es informativo y no sustituye el precio de cada farmacia.
        Las imágenes de internet no se publican sin autorización de reutilización.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([label, value]) => (
          <Card key={label} className="px-4 py-3">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{formatSpanishNumber(value)}</p>
          </Card>
        ))}
        <Card className="px-4 py-3">
          <p className="text-sm text-muted-foreground">Porcentaje de cobertura</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">{formatSpanishNumber(board.coveragePct)} %</p>
        </Card>
      </div>
      <Card className="space-y-2 p-4 text-sm">
        <p className="font-medium">Activación de IA del Maestro</p>
        <p>Independiente de las farmacias: {ai.independentFromPharmacies ? 'sí' : 'no'}.</p>
        <p>Clave de catálogo presente: {ai.keyPresent ? 'sí' : 'no'}.</p>
        <p>Llamadas autorizadas: {ai.callsAuthorized ? 'sí' : 'no'}.</p>
        <p>Modelo previsto: {ai.model}.</p>
        <p>Presupuesto: {ai.budgetEur == null ? 'no configurado' : `${ai.budgetEur} €`}.</p>
        <ul className="list-disc pl-5 text-muted-foreground">
          {ai.pending.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="text-muted-foreground">{ai.estimatedCosts.rates}</p>
      </Card>
      <CoverageActions sampleIds={sample.rows.map((row) => row.id)} />
    </div>
  );
}
