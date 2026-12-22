import { Card } from '@/components/ui/card';
import { HEFAME_SIMULATION_BASELINE } from '@/lib/catalog/hefame-simulation';
import { formatSpanishNumber } from '@/lib/catalog/master-format';
import { withSuperAdmin } from '@/lib/catalog/isolated-db';

async function loadStoredSimulation(profileId: string) {
  return withSuperAdmin(profileId, async (client) => {
    const result = await client.query<{
      id: string;
      status: string;
      source_name: string;
      reuse_rights: string;
      result: Record<string, unknown> | null;
    }>(
      `select id, status, source_name, reuse_rights, result
       from public.ff_catalog_universal_imports
       where source_name ilike '%hefame%'
       order by created_at desc
       limit 1`
    );
    return result.rows[0] ?? null;
  });
}

export async function HefameSimulationPanel({ profileId }: { profileId: string }) {
  const stored = await loadStoredSimulation(profileId);
  const summary = {
    ...HEFAME_SIMULATION_BASELINE,
    ...(stored?.result ?? {}),
  };

  const rows: Array<[string, number | string]> = [
    ['Referencias del catálogo histórico', Number(summary.rows ?? 8050)],
    ['Referencias nuevas', Number(summary.newRefs ?? 7844)],
    ['Coincidencias exactas', Number(summary.exactMatches ?? 26)],
    ['Coincidencias dudosas', Number(summary.doubtfulMatches ?? 180)],
    ['Duplicados por nombre', Number(summary.duplicates ?? 4)],
    ['Medicamentos que deben quedar excluidos', Number(summary.medicinesExcluded ?? 0)],
    ['Accesorios existentes', Number(summary.existingAccessories ?? 206)],
    ['Referencias de parafarmacia candidatas', Number(summary.parapharmacyCandidates ?? 7844)],
    ['Marcas identificadas en origen', Number(summary.brandsIdentified ?? 0)],
    ['Laboratorios identificados en coincidencias', Number(summary.laboratoriesIdentified ?? 9)],
    ['Referencias sin información suficiente', Number(summary.insufficientInfo ?? 8050)],
  ];

  return (
    <div className="space-y-4">
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Simulación Hefame</h2>
        <p className="text-sm text-muted-foreground">
          Catálogo histórico de 8.050 referencias. Los derechos de reutilización
          están pendientes. Esta pantalla no incorpora el contenido al Maestro ni
          al catálogo comercial de las farmacias.
        </p>
        <p className="text-sm">
          Estado de la importación recuperada:{' '}
          {stored ? `${stored.status} · derechos ${stored.reuse_rights}` : 'pendiente de recuperar en STAGING'}
        </p>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {typeof value === 'number' ? formatSpanishNumber(value) : value}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}
