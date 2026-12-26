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
  const deterministic = counts.snsAccessory;
  const reuseExisting = counts.withFamilyLabel;
  const medicinesInternal = counts.withMedicineId;
  const ambiguousParapharmacy = Math.max(0, counts.total - counts.snsAccessory - counts.withMedicineId);
  const aiCandidates = counts.otc;
  return {
    executed: false,
    groups: [
      { id: 'sns_accessory', label: 'Efectos y accesorios SNS', count: counts.snsAccessory, method: 'Clasificación determinista por family_label del nomenclátor' },
      { id: 'prescription', label: 'Medicamentos con receta', count: counts.prescription, method: 'Conservar ficha CIMA. Clasificación interna. Sin publicación.' },
      { id: 'special', label: 'Condiciones especiales de dispensación', count: counts.specialDispensing, method: 'Solo prescription_conditions oficiales. Nunca IA.' },
      { id: 'otc', label: 'Medicamentos sin receta', count: counts.otc, method: 'Conservar. Circuitos públicos cerrados. Revisión humana antes de cualquier visibilidad futura.' },
      { id: 'parapharmacy_gap', label: 'Referencias sin medicine_id ni accesorio', count: ambiguousParapharmacy, method: 'Reutilizar información existente; ahora es 0 en STAGING.' },
    ],
    steps: [
      '1. Clasificación determinista de los 4.675 efectos y accesorios por family_label.',
      '2. Reutilizar CIMA: receta, condiciones de prescripción, forma farmacéutica y ATC. No reclasificar con IA.',
      '3. Aplicar solo reglas validadas por SuperAdmin, con alcance explícito.',
      '4. IA únicamente para parafarmacia ambigua, nunca para clase regulatoria.',
      '5. Revisión humana de excepciones, medicamentos y cualquier publicación.',
    ],
    estimates: {
      deterministicHours: 2,
      ruleReviewHours: 8,
      aiOtcEur: Number(((aiCandidates * 500 * 0.1 + aiCandidates * 180 * 0.5) / 1_000_000 / 1.05).toFixed(4)),
      aiCeilingEur: Number(((aiCandidates * 500 * 0.1 + aiCandidates * 800 * 0.5) / 1_000_000 / 1.05).toFixed(4)),
      note: 'La IA no se lanza sobre medicamentos para decidir receta. El coste OTC es un techo hipotético si más adelante se enriqueciera texto interno.',
    },
    rollback: [
      'No escribir category_id hasta validar el árbol completo.',
      'Guardar valor anterior, autor y fecha en cada asignación.',
      'Permitir revertir por lote, laboratorio o regla.',
      'No borrar referencias ni FF-GEN.',
    ],
    conservation: {
      keepAllReferences: true,
      medicinesNotPublishable: true,
      massClassificationExecuted: false,
    },
    reuseExisting,
    medicinesInternal,
    deterministic,
  };
}
