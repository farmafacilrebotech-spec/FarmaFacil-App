import { looksLikeNationalCode } from '../../pharmacies/product-import-validate.ts';
import { gtinCheckDigitOk } from '../universal-import.ts';
import { fieldValue, namesClose } from './fields.ts';
import type { ExtractedPresentation, KnownMasterRef, MatchDecision } from './types.ts';

export function indexMaster(rows: KnownMasterRef[]) {
  const byCn = new Map<string, KnownMasterRef>();
  const byEan = new Map<string, KnownMasterRef>();
  const bySupplier = new Map<string, KnownMasterRef>();
  for (const row of rows) {
    if (row.cn) {
      byCn.set(row.cn, row);
      byCn.set(row.cn.replace(/^0+/, '') || row.cn, row);
    }
    if (row.ean) byEan.set(row.ean, row);
    if (row.supplierRef) bySupplier.set(row.supplierRef, row);
  }
  return { byCn, byEan, bySupplier, rows };
}

export function matchPresentation(
  presentation: ExtractedPresentation,
  index: ReturnType<typeof indexMaster>,
  seenCn: Map<string, number>,
  seenEan: Map<string, number>
): MatchDecision {
  const cn = fieldValue(presentation.fields, 'cn');
  const ean = fieldValue(presentation.fields, 'ean');
  const name = fieldValue(presentation.fields, 'nameOriginal') ?? '';
  const brand = fieldValue(presentation.fields, 'brand');
  const format = fieldValue(presentation.fields, 'format');
  const supplier = fieldValue(presentation.fields, 'supplierRef');
  const issues: string[] = [];

  if (cn && seenCn.has(cn)) {
    return decision('duplicate', 'cn', index.byCn.get(cn)?.id ?? null, false, [`CN repetido en el documento (fila ${seenCn.get(cn)}).`], 0.9);
  }
  if (ean && seenEan.has(ean)) {
    return decision('duplicate', 'ean', index.byEan.get(ean)?.id ?? null, false, [`EAN repetido en el documento (fila ${seenEan.get(ean)}).`], 0.9);
  }
  if (cn) seenCn.set(cn, presentation.rowIndex);
  if (ean) seenEan.set(ean, presentation.rowIndex);

  if (cn && !(looksLikeNationalCode(cn) || /^\d{6}$/.test(cn))) {
    issues.push('Código Nacional inválido. No se inventa otro.');
  }
  if (ean && !gtinCheckDigitOk(ean)) {
    issues.push('EAN/GTIN inválido. Se conservan los ceros iniciales.');
  }

  const cnHit = cn ? index.byCn.get(cn) ?? index.byCn.get(cn.replace(/^0+/, '') || cn) ?? null : null;
  const eanHit = ean && gtinCheckDigitOk(ean) ? index.byEan.get(ean) ?? null : null;
  if (cnHit && eanHit && cnHit.id !== eanHit.id) {
    return decision('conflict', 'cn', cnHit.id, isMedicine(cnHit) || isMedicine(eanHit), ['El CN y el EAN apuntan a referencias distintas.'], 0.4);
  }

  if (cn && !cnHit && eanHit) {
    return decision('conflict', 'ean', eanHit.id, isMedicine(eanHit), ['El CN es nuevo, pero el EAN ya pertenece a otra referencia.'], 0.4);
  }
  if (cnHit && ean && gtinCheckDigitOk(ean) && cnHit.ean && cnHit.ean !== ean) {
    return decision('conflict', 'cn', cnHit.id, isMedicine(cnHit), ['El EAN no coincide con el de la referencia identificada por CN.'], 0.4);
  }

  const hit = cnHit ?? eanHit;
  if (hit && isMedicine(hit)) {
    return decision('medicine', cnHit ? 'cn' : 'ean', hit.id, true, ['Medicamento detectado. Queda excluido del catálogo público.'], 0.99);
  }
  if (hit) {
    if (name && hit.name && !namesClose(name, hit.name) && format && hit.format && format !== hit.format) {
      return decision('conflict', cnHit ? 'cn' : 'ean', hit.id, false, ['La presentación no coincide con la referencia existente.'], 0.45);
    }
    const enrichable = Boolean(
      (!hit.description && fieldValue(presentation.fields, 'descriptionFull'))
      || (!hit.brand && brand)
      || presentation.photos.length
    );
    return decision(enrichable ? 'enriched' : 'existing', cnHit ? 'cn' : 'ean', hit.id, false, issues, 0.97);
  }

  if (supplier) {
    const supplierHit = index.bySupplier.get(supplier);
    if (supplierHit) {
      return decision('review', 'supplier', supplierHit.id, isMedicine(supplierHit), ['Coincidencia por referencia de proveedor. Requiere revisión.'], 0.7);
    }
  }

  if (!cn && !ean) {
    if (supplier) {
      return decision('new', 'supplier', null, false, ['Referencia interna de proveedor sin CN. Alta pendiente de validación. No se publica.'], 0.72);
    }
    const nameHits = index.rows.filter((row) => namesClose(name, row.name) && (!brand || !row.brand || namesClose(brand, row.brand)));
    if (nameHits.length === 1) {
      return decision('review', 'name', nameHits[0].id, isMedicine(nameHits[0]), ['Coincidencia de nombre, marca y presentación solo como propuesta de revisión.'], 0.4);
    }
    return decision('review', null, null, false, ['Faltan identificadores suficientes. Permanece en revisión.'], 0.2);
  }

  if (issues.length) return decision('review', null, null, false, issues, 0.3);
  if (cn) return decision('new', 'cn', null, false, ['CN nuevo. Alta pendiente de validación. No se publica.'], 0.8);
  return decision('review', 'ean', null, false, ['EAN sin CN. Permanece en revisión hasta validar el identificador.'], 0.5);
}

export function proposedFieldChanges(
  presentation: ExtractedPresentation,
  current: KnownMasterRef | null
): Array<{ field: string; before: string | null; after: string | null; blocked: boolean }> {
  const mapping: Array<[string, string | null]> = [
    ['display_name', fieldValue(presentation.fields, 'nameNormalized') ?? fieldValue(presentation.fields, 'nameOriginal')],
    ['brand', fieldValue(presentation.fields, 'brand')],
    ['laboratory_name', fieldValue(presentation.fields, 'laboratory')],
    ['format_label', fieldValue(presentation.fields, 'format')],
    ['family_label', fieldValue(presentation.fields, 'category')],
    ['subfamily_label', fieldValue(presentation.fields, 'subcategory')],
    ['description', fieldValue(presentation.fields, 'descriptionFull') ?? fieldValue(presentation.fields, 'descriptionShort')],
  ];
  return mapping.map(([field, after]) => {
    const before = current ? currentValue(current, field) : null;
    const blocked = Boolean(current?.validatedFields.includes(field) && before);
    return { field, before, after, blocked };
  }).filter((item) => item.after && item.after !== item.before);
}

function currentValue(current: KnownMasterRef, field: string): string | null {
  if (field === 'display_name') return current.name;
  if (field === 'brand') return current.brand;
  if (field === 'laboratory_name') return current.laboratory;
  if (field === 'format_label') return current.format;
  if (field === 'description') return current.description;
  return null;
}

function isMedicine(row: KnownMasterRef): boolean {
  return Boolean(row.medicineId) || row.regulatoryClass === 'OTC' || row.regulatoryClass === 'PRESCRIPTION';
}

function decision(
  status: MatchDecision['status'],
  matchKind: MatchDecision['matchKind'],
  matchId: string | null,
  medicineExcluded: boolean,
  issues: string[],
  confidence: number
): MatchDecision {
  return { status, matchKind, matchId, medicineExcluded, issues, confidence };
}
