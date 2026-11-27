import { explainIdentity } from './identity-contrast.ts';
import { sharedMasterAllowed, type UniversalReuseRights } from './universal-import.ts';

export const IMPORT_PAGE_SIZE = 25;

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const VERIFIED = new Set(['existing_cima', 'existing_accessory', 'exact']);

export type CatalogDatePrecision = 'day' | 'month' | 'year';

export type ImportActivity = {
  at: string;
  action: string;
  actor: string;
};

const ACTIVITY_LABELS: Record<string, string> = {
  consulted: 'Consulta de resultados',
  continued: 'Continuación de la sesión',
  report_csv: 'Descarga del informe CSV',
  report_xlsx: 'Descarga del informe XLSX',
  cancelled: 'Cancelación de la importación',
  analysis_finished: 'Análisis finalizado sin incorporar al maestro',
  review_purged: 'Eliminación de los datos de revisión',
};

export function activityLabel(action: string): string {
  return ACTIVITY_LABELS[action] ?? action;
}

export function importStatusLabel(status: string, reuseRights: string): string {
  if (status === 'draft') return 'Borrador';
  if (status === 'pending_validation') return 'Pendiente de validación';
  if (status === 'validated') {
    return sharedMasterAllowed(reuseRights as UniversalReuseRights)
      ? 'Pendiente de confirmación'
      : 'Analizada, pendiente de derechos';
  }
  if (status === 'analyzed') return 'En revisión';
  if (status === 'confirmed') return 'Importada';
  if (status === 'cancelled') return 'Cancelada';
  if (status === 'error') return 'Error';
  return 'En revisión';
}

export function reviewPurgeAllowed(input: { status: string; sourceName: string }): boolean {
  if (input.sourceName.toLowerCase().includes('hefame')) return false;
  return input.status === 'cancelled';
}

export function parseCatalogDate(
  value: string
): { catalogOn: string | null; precision: CatalogDatePrecision } | { error: string } {
  const text = value.trim();
  if (!text) return { catalogOn: null, precision: 'day' };
  if (/^\d{4}$/.test(text)) return { catalogOn: `${text}-01-01`, precision: 'year' };
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(text);
  if (month) return { catalogOn: `${text}-01`, precision: 'month' };
  const day = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(text);
  if (!day) return { error: 'Usa el año (AAAA), el mes (AAAA-MM) o el día (AAAA-MM-DD).' };
  const year = Number(day[1]);
  const monthNumber = Number(day[2]);
  const dayNumber = Number(day[3]);
  const parsed = new Date(Date.UTC(year, monthNumber - 1, dayNumber));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== monthNumber - 1
    || parsed.getUTCDate() !== dayNumber
  ) {
    return { error: 'La fecha del catálogo no existe.' };
  }
  return { catalogOn: text, precision: 'day' };
}

export function formatCatalogDate(catalogOn: string | null, precision: string): string {
  if (!catalogOn) return 'Sin fecha';
  const [year, month, day] = catalogOn.slice(0, 10).split('-');
  if (precision === 'year') return year;
  const monthName = MONTHS[Number(month) - 1] ?? month;
  if (precision === 'month') return `${monthName} de ${year}`;
  return `${day}/${month}/${year}`;
}

export function codeRoles(input: {
  decision: string;
  sourceCode: string | null;
  cn: string | null;
  supplierRef: string | null;
}): { original: string; candidate: string; verified: string; supplier: string } {
  const code = input.cn ?? '';
  const looksLikeCn = /^\d{6,7}$/.test(code);
  const verified = VERIFIED.has(input.decision) && looksLikeCn ? code : '';
  return {
    original: input.sourceCode || code,
    candidate: looksLikeCn && !verified ? code : '',
    verified,
    supplier: input.supplierRef ?? '',
  };
}

export type ReviewViewRow = {
  rowIndex: number;
  decision: string;
  sourceCode: string | null;
  cn: string | null;
  ean: string | null;
  supplierRef: string | null;
  name: string;
  laboratory: string | null;
  officialName: string | null;
  officialClass: string | null;
  officialLaboratory: string | null;
  officialCn: string | null;
  issues: { message: string }[];
};

export function reviewReasons(row: ReviewViewRow): string[] {
  if (row.officialName && row.name) {
    return explainIdentity(row.name, row.officialName).reasons;
  }
  return row.issues.map((issue) => issue.message).filter(Boolean);
}

export function reviewReportMatrix(rows: readonly ReviewViewRow[]): string[][] {
  const header = [
    'Fila',
    'Decisión',
    'Código original',
    'CN candidato',
    'CN verificado',
    'Referencia del proveedor',
    'EAN',
    'Nombre en el archivo',
    'Nombre en el maestro',
    'Laboratorio en el archivo',
    'Laboratorio en el maestro',
    'Motivos',
  ];
  return [
    header,
    ...rows.map((row) => {
      const codes = codeRoles(row);
      return [
        String(row.rowIndex),
        row.decision,
        codes.original,
        codes.candidate,
        codes.verified,
        codes.supplier,
        row.ean ?? '',
        row.name,
        row.officialName ?? '',
        row.laboratory ?? '',
        row.officialLaboratory ?? '',
        reviewReasons(row).join(' '),
      ];
    }),
  ];
}

export function reviewReportCsv(rows: readonly ReviewViewRow[]): string {
  return `${reviewReportMatrix(rows).map((line) => line.map(csvCell).join(';')).join('\n')}\n`;
}

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[;"\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}
