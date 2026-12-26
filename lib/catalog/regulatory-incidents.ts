import { withSuperAdmin } from './isolated-db.ts';

export type RegulatoryIncident = {
  pharmacyName: string;
  productId: string;
  name: string;
  nationalCode: string | null;
  ean: string | null;
  category: string | null;
  regulatoryClass: 'PRESCRIPTION' | 'OTC' | 'SNS_ACCESSORY' | 'PARAPHARMACY' | 'UNKNOWN';
  blockReason: string | null;
  incident: string | null;
  previouslyVisible: boolean;
};

export const REGULATORY_CLASS_LABELS: Record<RegulatoryIncident['regulatoryClass'], string> = {
  PRESCRIPTION: 'Medicamento con receta',
  OTC: 'Medicamento sin receta',
  SNS_ACCESSORY: 'Accesorio del SNS',
  PARAPHARMACY: 'Parafarmacia',
  UNKNOWN: 'Desconocida',
};

export const REGULATORY_REASON_LABELS: Record<string, string> = {
  medicamento_oficial: 'Medicamento según CIMA/AEMPS',
  datos_contradictorios: 'El CN y el EAN identifican presentaciones distintas',
  clase_oficial_desconocida: 'La presentación oficial no tiene clase conocida',
  cn_de_medicamento_sin_verificar: 'El CN es de la serie de medicamentos y no está en el Maestro',
  cn_ausente_del_maestro: 'El CN no está en el Maestro',
};

/** Devuelve null si la migración 194 no está aplicada. */
export async function loadRegulatoryIncidents(profileId: string): Promise<RegulatoryIncident[] | null> {
  return withSuperAdmin(profileId, async (client) => {
    const ready = await client.query<{ ready: boolean }>(
      `select to_regprocedure('public.ff_catalog_regulatory_incidents_v1()') is not null as ready`
    );
    if (!ready.rows[0]?.ready) return null;
    const result = await client.query<{ incidents: RegulatoryIncident[] }>(
      'select public.ff_catalog_regulatory_incidents_v1() as incidents'
    );
    return result.rows[0]?.incidents ?? [];
  });
}
