/**
 * Simulación de incorporación Hefame. No confirma ni publica el catálogo.
 * Los derechos de reutilización siguen pendientes.
 */

export const HEFAME_ISOLATED_IMPORT_ID = '3e570586-155c-41f5-977c-8fea7126cb02';

export type HefameSimulationSummary = {
  rows: number;
  newRefs: number;
  exactMatches: number;
  doubtfulMatches: number;
  duplicates: number;
  medicinesExcluded: number;
  existingAccessories: number;
  parapharmacyCandidates: number;
  brandsIdentified: number;
  laboratoriesIdentified: number;
  insufficientInfo: number;
  reuseRights: 'unreviewed';
  incorporated: false;
};

export const HEFAME_SIMULATION_BASELINE: HefameSimulationSummary = {
  rows: 8050,
  newRefs: 7844,
  exactMatches: 26,
  doubtfulMatches: 180,
  duplicates: 4,
  medicinesExcluded: 0,
  existingAccessories: 206,
  parapharmacyCandidates: 7844,
  brandsIdentified: 0,
  laboratoriesIdentified: 9,
  insufficientInfo: 8050,
  reuseRights: 'unreviewed',
  incorporated: false,
};

export function hefameConfirmBlocked(sourceName: string, rights: string): boolean {
  return sourceName.toLowerCase().includes('hefame') || rights === 'unreviewed';
}
