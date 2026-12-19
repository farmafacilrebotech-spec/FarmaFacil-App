/**
 * Alta masiva y exportación de farmacias.
 * Solo admite la modalidad Registrada: no crea piloto, plan, contrato ni cobro.
 */

export const PHARMACY_ROSTER_SHEET = 'Farmacias';

export type PharmacyRosterField =
  | 'name'
  | 'legal_name'
  | 'cif'
  | 'titular_colegiado'
  | 'titular_full_name'
  | 'titular_access_email'
  | 'official_pharmacy_code'
  | 'email'
  | 'phone'
  | 'web'
  | 'address_line'
  | 'postal_code'
  | 'city'
  | 'province'
  | 'country'
  | 'visible_name'
  | 'schedule'
  | 'whatsapp'
  | 'welcome_message'
  | 'primary_color'
  | 'secondary_color'
  | 'commercial_plan';

export type PharmacyRosterColumn = {
  field: PharmacyRosterField;
  header: string;
  required: boolean;
  format: string;
  example: string;
  aliases?: string[];
};

export const PHARMACY_ROSTER_COLUMNS: PharmacyRosterColumn[] = [
  {
    field: 'name',
    header: 'Nombre comercial',
    required: true,
    format: 'Texto. No puede repetirse.',
    example: 'Farmacia Ensayo Norte',
  },
  {
    field: 'legal_name',
    header: 'Razón social',
    required: false,
    format: 'Texto',
    example: 'Farmacia Ensayo Norte S.L.',
  },
  {
    field: 'cif',
    header: 'CIF / NIF',
    required: false,
    format: 'CIF (letra y 7-8 dígitos) o NIF (8 dígitos y letra)',
    example: 'B73915031',
  },
  {
    field: 'titular_colegiado',
    header: 'Nº colegiado/a titular',
    required: false,
    format: 'Texto',
    example: '28199002',
  },
  {
    field: 'titular_full_name',
    header: 'Nombre y apellidos del titular',
    required: false,
    format: 'Texto. Se recupera en Usuarios y accesos.',
    example: 'Carmen Soler Vidal',
  },
  {
    field: 'titular_access_email',
    header: 'Email de acceso del titular',
    required: false,
    format: 'Correo de entrada. No es el contacto público ni el de facturación.',
    example: 'titular.norte@pruebas.farmafacil.solutions',
  },
  {
    field: 'official_pharmacy_code',
    header: 'Código oficial de farmacia',
    required: false,
    format: 'Texto. No es el QR ni el id interno.',
    example: 'FF-ENSAYO-01',
  },
  {
    field: 'email',
    header: 'Email de contacto público',
    required: false,
    format: 'correo@dominio. Distinto del acceso del titular y de facturación.',
    example: 'pruebas@farmafacil.solutions',
    aliases: ['email', 'email publico', 'email de contacto'],
  },
  {
    field: 'phone',
    header: 'Teléfono',
    required: false,
    format: '9 dígitos, con o sin +34',
    example: '910000211',
  },
  {
    field: 'web',
    header: 'Web',
    required: false,
    format: 'https://…',
    example: 'https://pruebas.farmafacil.solutions/norte',
  },
  {
    field: 'address_line',
    header: 'Dirección',
    required: false,
    format: 'Texto',
    example: 'Calle del Ensayo 21',
  },
  {
    field: 'postal_code',
    header: 'Código postal',
    required: false,
    format: '5 dígitos si el país es ES',
    example: '28004',
  },
  {
    field: 'city',
    header: 'Ciudad',
    required: false,
    format: 'Texto',
    example: 'Madrid',
  },
  {
    field: 'province',
    header: 'Provincia',
    required: false,
    format: 'Texto',
    example: 'Madrid',
  },
  {
    field: 'country',
    header: 'País',
    required: false,
    format: 'ES si se deja vacío',
    example: 'ES',
  },
  {
    field: 'visible_name',
    header: 'Nombre visible',
    required: false,
    format: 'Texto',
    example: 'Farmacia Ensayo Norte',
  },
  {
    field: 'schedule',
    header: 'Horario',
    required: false,
    format: 'Texto',
    example: 'Lunes a viernes, 9:00–14:00',
  },
  {
    field: 'whatsapp',
    header: 'WhatsApp',
    required: false,
    format: '9 dígitos, con o sin +34',
    example: '910000211',
  },
  {
    field: 'welcome_message',
    header: 'Mensaje de bienvenida',
    required: false,
    format: 'Texto',
    example: 'Farmacia de prueba. Sin contratación ni cobros.',
  },
  {
    field: 'primary_color',
    header: 'Color primario',
    required: false,
    format: '#RRGGBB',
    example: '#1ABBB3',
  },
  {
    field: 'secondary_color',
    header: 'Color secundario',
    required: false,
    format: '#RRGGBB',
    example: '#0B0B0B',
  },
  {
    field: 'commercial_plan',
    header: 'Modalidad',
    required: false,
    format: 'Vacío o Registrada. Cualquier otra se rechaza.',
    example: 'Registrada',
  },
];

export type PharmacyRosterInput = Record<PharmacyRosterField, string>;

export type PharmacyRosterIssue = {
  row: number;
  field: PharmacyRosterField | 'fila';
  message: string;
};

export type ExistingPharmacyIdentity = {
  name: string;
  cif?: string | null;
  officialCode?: string | null;
};

export type PharmacyRosterPreviewRow = {
  row: number;
  input: PharmacyRosterInput;
  issues: PharmacyRosterIssue[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CIF_RE = /^[A-Z]\d{7,8}[A-Z0-9]?$/;
const NIF_RE = /^\d{8}[A-Z]$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const POSTAL_ES_RE = /^\d{5}$/;

export function emptyRosterInput(): PharmacyRosterInput {
  return {
    name: '',
    legal_name: '',
    cif: '',
    titular_colegiado: '',
    titular_full_name: '',
    titular_access_email: '',
    official_pharmacy_code: '',
    email: '',
    phone: '',
    web: '',
    address_line: '',
    postal_code: '',
    city: '',
    province: '',
    country: '',
    visible_name: '',
    schedule: '',
    whatsapp: '',
    welcome_message: '',
    primary_color: '',
    secondary_color: '',
    commercial_plan: '',
  };
}

export function normalizeRosterText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTaxId(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]/g, '');
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

export function isRegisteredModality(value: string): boolean {
  const text = normalizeRosterText(value);
  return (
    text === '' ||
    text === 'registrada' ||
    text === 'registrada sin contratacion' ||
    text === 'sin contratacion'
  );
}

function validPhone(value: string): boolean {
  let n = digits(value);
  if (n.startsWith('34') && n.length === 11) n = n.slice(2);
  return /^[6-9]\d{8}$/.test(n);
}

export function rosterHeaders(): string[] {
  return PHARMACY_ROSTER_COLUMNS.map((column) => column.header);
}

export function rosterRowsFromSheet(
  headers: string[],
  rows: string[][]
): Array<{ row: number; input: PharmacyRosterInput }> {
  const indexByHeader = new Map<string, number>();
  headers.forEach((header, index) => {
    indexByHeader.set(normalizeRosterText(header), index);
  });

  return rows
    .map((cells, offset) => {
      const input = emptyRosterInput();
      for (const column of PHARMACY_ROSTER_COLUMNS) {
        const names = [column.header, ...(column.aliases ?? [])];
        const index = names
          .map((name) => indexByHeader.get(normalizeRosterText(name)))
          .find((value) => value != null);
        input[column.field] =
          index == null ? '' : String(cells[index] ?? '').trim();
      }
      return { row: offset + 2, input };
    })
    .filter((entry) =>
      Object.values(entry.input).some((value) => value.trim() !== '')
    );
}

export function missingRosterHeaders(headers: string[]): string[] {
  const present = new Set(headers.map((header) => normalizeRosterText(header)));
  return PHARMACY_ROSTER_COLUMNS.filter(
    (column) => column.required && !present.has(normalizeRosterText(column.header))
  ).map((column) => column.header);
}

export function reviewPharmacyRoster(input: {
  rows: Array<{ row: number; input: PharmacyRosterInput }>;
  existing: ExistingPharmacyIdentity[];
}): PharmacyRosterPreviewRow[] {
  const existingNames = new Set(
    input.existing.map((item) => normalizeRosterText(item.name)).filter(Boolean)
  );
  const existingCifs = new Set(
    input.existing
      .map((item) => normalizeTaxId(item.cif ?? ''))
      .filter(Boolean)
  );
  const existingCodes = new Set(
    input.existing
      .map((item) => normalizeRosterText(item.officialCode ?? ''))
      .filter(Boolean)
  );
  const seenNames = new Map<string, number>();
  const seenCifs = new Map<string, number>();
  const seenCodes = new Map<string, number>();

  return input.rows.map((entry) => {
    const issues: PharmacyRosterIssue[] = [];
    const value = entry.input;
    const nameKey = normalizeRosterText(value.name);
    const cifKey = normalizeTaxId(value.cif);
    const codeKey = normalizeRosterText(value.official_pharmacy_code);

    if (!nameKey) {
      issues.push({
        row: entry.row,
        field: 'name',
        message: 'El nombre comercial es obligatorio.',
      });
    } else if (seenNames.has(nameKey)) {
      issues.push({
        row: entry.row,
        field: 'name',
        message: `El nombre se repite en la fila ${seenNames.get(nameKey)}.`,
      });
    } else if (existingNames.has(nameKey)) {
      issues.push({
        row: entry.row,
        field: 'name',
        message: 'Ya existe una farmacia con este nombre. No se modifica.',
      });
    } else {
      seenNames.set(nameKey, entry.row);
    }

    if (cifKey) {
      if (!CIF_RE.test(cifKey) && !NIF_RE.test(cifKey)) {
        issues.push({
          row: entry.row,
          field: 'cif',
          message: 'El CIF/NIF no tiene un formato válido.',
        });
      } else if (seenCifs.has(cifKey)) {
        issues.push({
          row: entry.row,
          field: 'cif',
          message: `El CIF/NIF se repite en la fila ${seenCifs.get(cifKey)}.`,
        });
      } else if (existingCifs.has(cifKey)) {
        issues.push({
          row: entry.row,
          field: 'cif',
          message: 'Ya existe una farmacia con este CIF/NIF. No se modifica.',
        });
      } else {
        seenCifs.set(cifKey, entry.row);
      }
    }

    if (codeKey) {
      if (seenCodes.has(codeKey)) {
        issues.push({
          row: entry.row,
          field: 'official_pharmacy_code',
          message: `El código oficial se repite en la fila ${seenCodes.get(codeKey)}.`,
        });
      } else if (existingCodes.has(codeKey)) {
        issues.push({
          row: entry.row,
          field: 'official_pharmacy_code',
          message: 'Ya existe una farmacia con este código oficial. No se modifica.',
        });
      } else {
        seenCodes.set(codeKey, entry.row);
      }
    }

    if (value.email && !EMAIL_RE.test(value.email)) {
      issues.push({
        row: entry.row,
        field: 'email',
        message: 'El email de contacto público no es válido.',
      });
    }
    if (value.titular_access_email && !EMAIL_RE.test(value.titular_access_email)) {
      issues.push({
        row: entry.row,
        field: 'titular_access_email',
        message: 'El email de acceso del titular no es válido.',
      });
    }
    if (value.phone && !validPhone(value.phone)) {
      issues.push({
        row: entry.row,
        field: 'phone',
        message: 'El teléfono debe tener 9 dígitos.',
      });
    }
    if (value.whatsapp && !validPhone(value.whatsapp)) {
      issues.push({
        row: entry.row,
        field: 'whatsapp',
        message: 'El WhatsApp debe tener 9 dígitos.',
      });
    }
    if (value.web && !/^https?:\/\/\S+$/i.test(value.web)) {
      issues.push({
        row: entry.row,
        field: 'web',
        message: 'La web debe empezar por http:// o https://.',
      });
    }
    const country = (value.country || 'ES').trim().toUpperCase();
    if (value.postal_code && country === 'ES' && !POSTAL_ES_RE.test(value.postal_code)) {
      issues.push({
        row: entry.row,
        field: 'postal_code',
        message: 'El código postal español debe tener 5 dígitos.',
      });
    }
    if (value.primary_color && !HEX_RE.test(value.primary_color)) {
      issues.push({
        row: entry.row,
        field: 'primary_color',
        message: 'El color primario debe ser #RRGGBB.',
      });
    }
    if (value.secondary_color && !HEX_RE.test(value.secondary_color)) {
      issues.push({
        row: entry.row,
        field: 'secondary_color',
        message: 'El color secundario debe ser #RRGGBB.',
      });
    }
    if (!isRegisteredModality(value.commercial_plan)) {
      issues.push({
        row: entry.row,
        field: 'commercial_plan',
        message:
          'Solo se importa la modalidad Registrada. No se activa piloto, plan, contrato ni cobro.',
      });
    }

    return { row: entry.row, input: value, issues };
  });
}
