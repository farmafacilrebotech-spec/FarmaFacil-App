/**
 * Plan de clasificación progresiva del Maestro.
 * No ejecuta la clasificación masiva.
 */

export type MasterAuditCounts = {
  total: number;
  withoutCategory: number;
  prescription: number;
  otc: number;
  snsAccessory: number;
  specialDispensing: number;
  ordinaryPrescription: number;
  withMedicineId: number;
  withFamilyLabel: number;
  withBrand: number;
  withPurpose: number;
  withDescription: number;
  genericTypes: number;
};

export const STAGING_MASTER_AUDIT_20261224: MasterAuditCounts = {
  total: 46771,
  withoutCategory: 46771,
  prescription: 39146,
  otc: 2950,
  snsAccessory: 4675,
  specialDispensing: 12260,
  ordinaryPrescription: 26886,
  withMedicineId: 42096,
  withFamilyLabel: 4675,
  withBrand: 0,
  withPurpose: 0,
  withDescription: 1,
  genericTypes: 100,
};

export function progressiveClassificationPlan(counts: MasterAuditCounts = STAGING_MASTER_AUDIT_20261224) {
  return {
    executed: false,
    // Los cuatro grupos no se solapan y suman el total.
    groups: [
      { id: 'prescription', label: 'Medicamentos con receta ordinaria', count: counts.ordinaryPrescription, method: 'Clase tomada de CIMA. Uso interno.' },
      { id: 'special', label: 'Medicamentos con receta y condiciones especiales', count: counts.specialDispensing, method: 'Condiciones tomadas de CIMA. Uso interno.' },
      { id: 'sns_accessory', label: 'Efectos y accesorios SNS', count: counts.snsAccessory, method: 'Correspondencia por familia del nomenclátor.' },
      { id: 'otc', label: 'Medicamentos sin receta', count: counts.otc, method: 'Clase tomada de CIMA. Uso interno.' },
    ],
    // Sin ficha CIMA ni familia SNS. Es lo único que podría necesitar IA.
    aiCandidates: Math.max(0, counts.total - counts.snsAccessory - counts.withMedicineId),
  };
}
