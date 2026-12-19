import {
  PHARMACY_ROSTER_COLUMNS,
  PHARMACY_ROSTER_SHEET,
  rosterHeaders,
  type PharmacyRosterInput,
} from './pharmacy-roster.ts';
import { buildXlsx, type XlsxSheet } from './simple-xlsx.ts';

const WIDTHS = PHARMACY_ROSTER_COLUMNS.map((column) =>
  column.required ? 28 : 24
);

function fieldsSheet(): XlsxSheet {
  return {
    name: 'Campos',
    widths: [28, 16, 56, 42],
    rows: [
      ['Campo', 'Obligatorio', 'Formato', 'Ejemplo'],
      ...PHARMACY_ROSTER_COLUMNS.map((column) => [
        column.header,
        column.required ? 'Sí' : 'No',
        column.format,
        column.example,
      ]),
      [
        'Alta',
        'Sí',
        'La importación solo crea farmacias Registradas, sin piloto, plan, contrato ni cobro.',
        'Registrada',
      ],
    ],
  };
}

export function pharmacyRosterTemplateBytes(): Uint8Array {
  return buildXlsx([
    {
      name: PHARMACY_ROSTER_SHEET,
      widths: WIDTHS,
      rows: [rosterHeaders()],
    },
    fieldsSheet(),
  ]);
}

export function pharmacyRosterBytes(
  rows: PharmacyRosterInput[]
): Uint8Array {
  return buildXlsx([
    {
      name: PHARMACY_ROSTER_SHEET,
      widths: WIDTHS,
      rows: [
        rosterHeaders(),
        ...rows.map((row) =>
          PHARMACY_ROSTER_COLUMNS.map((column) => row[column.field] ?? '')
        ),
      ],
    },
    fieldsSheet(),
  ]);
}

export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}
