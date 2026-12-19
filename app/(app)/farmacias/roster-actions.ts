'use server';

import { revalidatePath } from 'next/cache';

import { createPharmacyAction } from '@/app/(app)/farmacias/actions';
import { parseSpreadsheetFile } from '@/lib/import/parse-file';
import {
  bytesToBase64,
  pharmacyRosterBytes,
  pharmacyRosterTemplateBytes,
} from '@/lib/pharmacies/pharmacy-roster-workbook';
import {
  missingRosterHeaders,
  reviewPharmacyRoster,
  rosterRowsFromSheet,
  type ExistingPharmacyIdentity,
  type PharmacyRosterInput,
  type PharmacyRosterPreviewRow,
} from '@/lib/pharmacies/pharmacy-roster';
import { titularFromExtra } from '@/lib/pharmacies/titular-access';
import { createClient } from '@/lib/supabase/server';

const MAX_IMPORT_ROWS = 100;

async function existingIdentities(): Promise<ExistingPharmacyIdentity[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('pharmacies')
    .select('name, cif, official_pharmacy_code');
  if (error) {
    throw new Error('No se han podido comprobar las farmacias existentes.');
  }
  return (data ?? []).map((row) => ({
    name: String(row.name ?? ''),
    cif: (row.cif as string | null) ?? null,
    officialCode: (row.official_pharmacy_code as string | null) ?? null,
  }));
}

export async function downloadPharmacyRosterTemplateAction(): Promise<
  { ok: true; filename: string; base64: string } | { ok: false; error: string }
> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Debes iniciar sesión.' };
  return {
    ok: true,
    filename: 'farmafacil-plantilla-farmacias.xlsx',
    base64: bytesToBase64(pharmacyRosterTemplateBytes()),
  };
}

export async function previewPharmacyImportAction(formData: FormData): Promise<
  | {
      ok: true;
      rows: PharmacyRosterPreviewRow[];
      ready: number;
      blocked: number;
    }
  | { ok: false; error: string }
> {
  const file = formData.get('file');
  if (!(file instanceof File)) {
    return { ok: false, error: 'Selecciona un archivo .xlsx.' };
  }
  const parsed = await parseSpreadsheetFile(file);
  if (!parsed.ok) return parsed;

  const missing = missingRosterHeaders(parsed.data.headers);
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Faltan columnas obligatorias: ${missing.join(', ')}. Descarga la plantilla.`,
    };
  }

  const rows = rosterRowsFromSheet(parsed.data.headers, parsed.data.rows);
  if (rows.length === 0) {
    return { ok: false, error: 'El archivo no tiene farmacias para importar.' };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `El archivo supera las ${MAX_IMPORT_ROWS} farmacias. Divídelo.`,
    };
  }

  try {
    const reviewed = reviewPharmacyRoster({
      rows,
      existing: await existingIdentities(),
    });
    const blocked = reviewed.filter((row) => row.issues.length > 0).length;
    return {
      ok: true,
      rows: reviewed,
      ready: reviewed.length - blocked,
      blocked,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'No se ha podido revisar el archivo.',
    };
  }
}

export async function commitPharmacyImportAction(
  rows: PharmacyRosterInput[]
): Promise<
  | { ok: true; created: number }
  | { ok: false; error: string; created: number }
> {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: 'No hay filas para importar.', created: 0 };
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      error: `Máximo ${MAX_IMPORT_ROWS} farmacias por importación.`,
      created: 0,
    };
  }

  let existing: ExistingPharmacyIdentity[];
  try {
    existing = await existingIdentities();
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'No se han podido comprobar los duplicados.',
      created: 0,
    };
  }

  const reviewed = reviewPharmacyRoster({
    rows: rows.map((input, index) => ({ row: index + 2, input })),
    existing,
  });
  const blocked = reviewed.filter((row) => row.issues.length > 0);
  if (blocked.length > 0) {
    return {
      ok: false,
      error: `Hay ${blocked.length} fila${blocked.length === 1 ? '' : 's'} con errores. Corrige el archivo antes de confirmar. No se ha creado ninguna farmacia.`,
      created: 0,
    };
  }

  let created = 0;
  for (const row of reviewed) {
    const input = row.input;
    const result = await createPharmacyAction({
      name: input.name,
      commercial_plan: 'registrada',
      legal_name: input.legal_name || undefined,
      cif: input.cif || undefined,
      titular_colegiado: input.titular_colegiado || undefined,
      titular_full_name: input.titular_full_name || undefined,
      titular_access_email: input.titular_access_email || undefined,
      official_pharmacy_code: input.official_pharmacy_code || undefined,
      email: input.email || undefined,
      phone: input.phone || undefined,
      web: input.web || undefined,
      address_line: input.address_line || undefined,
      postal_code: input.postal_code || undefined,
      city: input.city || undefined,
      province: input.province || undefined,
      country: input.country || 'ES',
      visible_name: input.visible_name || undefined,
      schedule: input.schedule || undefined,
      whatsapp: input.whatsapp || undefined,
      welcome_message: input.welcome_message || undefined,
      primary_color: input.primary_color || undefined,
      secondary_color: input.secondary_color || undefined,
      settings_phone: input.phone || undefined,
      settings_email: input.email || undefined,
      logo_color: input.primary_color || undefined,
    });
    if (!result.ok) {
      return {
        ok: false,
        error:
          created > 0
            ? `Se han creado ${created} farmacias y luego ha fallado «${input.name}»: ${result.error}`
            : result.error,
        created,
      };
    }
    created += 1;
    existing.push({
      name: input.name,
      cif: input.cif,
      officialCode: input.official_pharmacy_code,
    });
  }

  revalidatePath('/farmacias');
  return { ok: true, created };
}

export async function exportPharmaciesRosterAction(ids: string[]): Promise<
  { ok: true; filename: string; base64: string; count: number } | { ok: false; error: string }
> {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (unique.length === 0) {
    return {
      ok: true,
      filename: 'farmafacil-farmacias.xlsx',
      base64: bytesToBase64(pharmacyRosterBytes([])),
      count: 0,
    };
  }
  if (unique.length > 1000) {
    return { ok: false, error: 'Demasiadas farmacias para un solo archivo.' };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Debes iniciar sesión.' };

  let query = supabase.from('pharmacies').select(
    `
      id,
      name,
      legal_name,
      cif,
      titular_colegiado,
      official_pharmacy_code,
      email,
      phone,
      web,
      address_line,
      postal_code,
      city,
      province,
      country,
      logo_color,
      plan:plans ( key ),
      pharmacy_branding ( primary_color, secondary_color, welcome_message ),
      pharmacy_settings ( visible_name, schedule, whatsapp, extra )
    `
  );
  if (unique.length > 0) query = query.in('id', unique);

  const { data, error } = await query;
  if (error) {
    return { ok: false, error: 'No se han podido exportar las farmacias.' };
  }

  const order = new Map(unique.map((id, index) => [id, index]));
  const records = [...(data ?? [])].sort((a, b) => {
    const ai = order.get(String(a.id)) ?? 0;
    const bi = order.get(String(b.id)) ?? 0;
    return ai - bi;
  });

  const rows: PharmacyRosterInput[] = records.map((row) => {
    const branding = Array.isArray(row.pharmacy_branding)
      ? row.pharmacy_branding[0]
      : row.pharmacy_branding;
    const settings = Array.isArray(row.pharmacy_settings)
      ? row.pharmacy_settings[0]
      : row.pharmacy_settings;
    const plan = Array.isArray(row.plan) ? row.plan[0] : row.plan;
    const planKey = String(plan?.key ?? '').trim();
    const titular = titularFromExtra(settings?.extra);
    return {
      name: String(row.name ?? ''),
      legal_name: String(row.legal_name ?? ''),
      cif: String(row.cif ?? ''),
      titular_colegiado: String(row.titular_colegiado ?? ''),
      titular_full_name: titular.fullName,
      titular_access_email: titular.accessEmail,
      official_pharmacy_code: String(row.official_pharmacy_code ?? ''),
      email: String(row.email ?? ''),
      phone: String(row.phone ?? ''),
      web: String(row.web ?? ''),
      address_line: String(row.address_line ?? ''),
      postal_code: String(row.postal_code ?? ''),
      city: String(row.city ?? ''),
      province: String(row.province ?? ''),
      country: String(row.country ?? ''),
      visible_name: String(settings?.visible_name ?? ''),
      schedule: String(settings?.schedule ?? ''),
      whatsapp: String(settings?.whatsapp ?? ''),
      welcome_message: String(branding?.welcome_message ?? ''),
      primary_color: String(branding?.primary_color ?? row.logo_color ?? ''),
      secondary_color: String(branding?.secondary_color ?? ''),
      commercial_plan: planKey || 'Registrada',
    };
  });

  return {
    ok: true,
    filename: 'farmafacil-farmacias.xlsx',
    base64: bytesToBase64(pharmacyRosterBytes(rows)),
    count: rows.length,
  };
}
