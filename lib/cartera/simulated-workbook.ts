import { CARTERA_SHEETS, type CarteraSheetSchema } from './sheet-schema.ts';
import type { SheetRow } from './sheet-validate.ts';

function emptyRow(sheet: CarteraSheetSchema): SheetRow {
  return Object.fromEntries(sheet.headers.map((header) => [header, '']));
}

function fill(sheet: CarteraSheetSchema, values: Record<string, string>): SheetRow {
  return { ...emptyRow(sheet), ...values };
}

/** Conserva el libro mínimo de validación. No es la interfaz de Cartera. */
export function buildSimulatedWorkbook(): Record<string, SheetRow[]> {
  const byName = Object.fromEntries(
    CARTERA_SHEETS.map((sheet) => [sheet.pestana, sheet])
  ) as Record<string, CarteraSheetSchema>;

  return {
    Oportunidades: [
      fill(byName.Oportunidades, {
        'ID oportunidad': 'SIM-OPP-001',
        farmacia_id: '',
        Estado: 'Nueva',
      }),
    ],
  };
}
