import type { DictionaryEntry, GenericTypeRef, IntelligenceContext, IntelligenceInput } from './schema.ts';

export type SyntheticExpectation = {
  id: string;
  name: string;
  brand: string | null;
  manufacturer: string | null;
  family: string | null;
  subfamily: string | null;
  quantity: string | null;
  unit: string | null;
  format: string | null;
  pack: string | null;
  genericType: string | null;
  officialName: string | null;
  officialLaboratory: string | null;
};

export const SYNTHETIC_DICTIONARIES: DictionaryEntry[] = [
  { kind: 'brand', scope: 'global', sourceName: null, term: 'NUBEL', value: 'NUBEL', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'ORALIN', value: 'ORALIN', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'BEBELIN', value: 'BEBELIN', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'NUTRIA', value: 'NUTRIA', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'VITANEX', value: 'VITANEX', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'SANIX', value: 'SANIX', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'CAPILIA', value: 'CAPILIA', familyName: null, subfamilyName: null, status: 'approved' },
  { kind: 'brand', scope: 'global', sourceName: null, term: 'DUSOL', value: 'DUSOL', familyName: null, subfamilyName: null, status: 'approved' },
];

export const SYNTHETIC_GENERIC_TYPES: GenericTypeRef[] = [
  { id: 'FF-GEN-001', name: 'Tipo sintético 1' },
  { id: 'FF-GEN-002', name: 'Tipo sintético 2' },
];

type Template = Omit<SyntheticExpectation, 'id' | 'quantity' | 'unit' | 'format'> & {
  sizes?: { quantity: string; unit: string }[];
};

function withSizes(template: Template): SyntheticExpectation[] {
  const sizes = template.sizes ?? [{ quantity: template.pack, unit: '' }].filter(() => false);
  const usable = template.sizes && template.sizes.length > 0 ? template.sizes : [null];
  return usable.map((size) => ({
    id: '',
    name: size ? template.name.replace('{size}', `${size.quantity} ${size.unit}`) : template.name,
    brand: template.brand,
    manufacturer: template.manufacturer,
    family: template.family,
    subfamily: template.subfamily,
    quantity: size?.quantity ?? null,
    unit: size?.unit ?? null,
    format: size ? `${size.quantity} ${size.unit}` : null,
    pack: template.pack,
    genericType: template.genericType,
    officialName: template.officialName,
    officialLaboratory: template.officialLaboratory,
  }));
}

const ML = [{ quantity: '30', unit: 'ML' }, { quantity: '50', unit: 'ML' }, { quantity: '100', unit: 'ML' }];
const G = [{ quantity: '75', unit: 'G' }, { quantity: '125', unit: 'G' }];

const TEMPLATES: Template[] = [
  { name: 'NUBEL CREMA FACIAL HIDRATANTE {size}', brand: 'NUBEL', manufacturer: null, family: 'Dermocosmética', subfamily: 'Hidratación facial', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: ML },
  { name: 'NUBEL SERUM FACIAL {size}', brand: 'NUBEL', manufacturer: null, family: 'Dermocosmética', subfamily: 'Hidratación facial', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: ML },
  { name: 'NUBEL GEL LIMPIADOR {size}', brand: 'NUBEL', manufacturer: null, family: 'Dermocosmética', subfamily: 'Limpieza facial', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: ML },
  { name: 'NUBEL LIMPIEZA FACIAL {size}', brand: 'NUBEL', manufacturer: null, family: 'Dermocosmética', subfamily: 'Limpieza facial', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '200', unit: 'ML' }] },
  { name: 'ORALIN PASTA DENTAL {size}', brand: 'ORALIN', manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: G },
  { name: 'ORALIN CEPILLO DENTAL SUAVE', brand: 'ORALIN', manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'ORALIN COLUTORIO {size}', brand: 'ORALIN', manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '500', unit: 'ML' }] },
  { name: 'ORALIN ENJUAGUE BUCAL {size}', brand: 'ORALIN', manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '250', unit: 'ML' }] },
  { name: 'NUBEL GEL DE DUCHA {size}', brand: 'NUBEL', manufacturer: 'Laboratorio Nubel', family: 'Higiene personal', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '500', unit: 'ML' }, { quantity: '750', unit: 'ML' }] },
  { name: 'NUBEL JABON DE MANOS {size}', brand: 'NUBEL', manufacturer: null, family: 'Higiene personal', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '300', unit: 'ML' }] },
  { name: 'NUBEL DESODORANTE {size}', brand: 'NUBEL', manufacturer: null, family: 'Higiene personal', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '50', unit: 'ML' }, { quantity: '150', unit: 'ML' }] },
  { name: 'BEBELIN PAÑAL TALLA 3 {size}', brand: 'BEBELIN', manufacturer: null, family: 'Bebé e infantil', subfamily: 'Higiene bebé', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '40', unit: 'U' }] },
  { name: 'BEBELIN TOALLITAS {size}', brand: 'BEBELIN', manufacturer: null, family: 'Bebé e infantil', subfamily: 'Higiene bebé', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '60', unit: 'U' }, { quantity: '120', unit: 'U' }] },
  { name: 'BEBELIN LECHE INFANTIL {size}', brand: 'BEBELIN', manufacturer: null, family: 'Bebé e infantil', subfamily: 'Higiene bebé', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '800', unit: 'G' }] },
  { name: 'BEBELIN CHAMPU BEBE {size}', brand: 'BEBELIN', manufacturer: null, family: 'Bebé e infantil', subfamily: 'Higiene bebé', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '200', unit: 'ML' }] },
  { name: 'NUTRIA BATIDO PROTEICO {size}', brand: 'NUTRIA', manufacturer: null, family: 'Nutrición y dietética', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '400', unit: 'G' }, { quantity: '750', unit: 'G' }] },
  { name: 'NUTRIA SUSTITUTIVO VAINILLA {size}', brand: 'NUTRIA', manufacturer: null, family: 'Nutrición y dietética', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '400', unit: 'G' }] },
  { name: 'VITANEX MAGNESIO {size}', brand: 'VITANEX', manufacturer: null, family: 'Vitaminas y complementos', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '60', unit: 'COMPRIMIDOS' }] },
  { name: 'VITANEX VITAMINA C {size}', brand: 'VITANEX', manufacturer: null, family: 'Vitaminas y complementos', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '30', unit: 'COMPRIMIDOS' }] },
  { name: 'VITANEX OMEGA 3 {size}', brand: 'VITANEX', manufacturer: null, family: 'Vitaminas y complementos', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '90', unit: 'COMP' }] },
  { name: 'DUSOL PROTECTOR SOLAR {size}', brand: 'DUSOL', manufacturer: null, family: 'Protección solar', subfamily: 'Solar adulto', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '50', unit: 'ML' }, { quantity: '200', unit: 'ML' }] },
  { name: 'DUSOL PROTECTOR SOLAR INFANTIL {size}', brand: 'DUSOL', manufacturer: null, family: 'Protección solar', subfamily: 'Solar infantil', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '200', unit: 'ML' }] },
  { name: 'DUSOL FPS 50 {size}', brand: 'DUSOL', manufacturer: null, family: 'Protección solar', subfamily: 'Solar adulto', pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '50', unit: 'ML' }] },
  { name: 'CAPILIA CHAMPU {size}', brand: 'CAPILIA', manufacturer: null, family: 'Cuidado capilar', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '250', unit: 'ML' }, { quantity: '400', unit: 'ML' }] },
  { name: 'CAPILIA ACONDICIONADOR {size}', brand: 'CAPILIA', manufacturer: null, family: 'Cuidado capilar', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '250', unit: 'ML' }] },
  { name: 'SANIX APOSITO ESTERIL', brand: 'SANIX', manufacturer: null, family: 'Equipamiento sanitario', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'SANIX VENDA {size}', brand: 'SANIX', manufacturer: null, family: 'Equipamiento sanitario', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '5', unit: 'M' }] },
  { name: 'SANIX PRODUCTO SANITARIO {size}', brand: 'SANIX', manufacturer: null, family: 'Equipamiento sanitario', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null, sizes: [{ quantity: '10', unit: 'U' }] },
  { name: 'NUBEL CREMA FACIAL HIDRATANTE 50 ML DUPLO', brand: 'NUBEL', manufacturer: null, family: 'Dermocosmética', subfamily: 'Hidratación facial', pack: '2', genericType: null, officialName: null, officialLaboratory: null },
  { name: 'ORALIN PASTA DENTAL 75 G PACK DE 3', brand: 'ORALIN', manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: '3', genericType: null, officialName: null, officialLaboratory: null },
  { name: 'DUSOL PROTECTOR SOLAR 50 ML 2 UDS', brand: 'DUSOL', manufacturer: null, family: 'Protección solar', subfamily: 'Solar adulto', pack: '2', genericType: null, officialName: null, officialLaboratory: null },
  { name: 'BEBELIN TOALLITAS 60 U DUPLO', brand: 'BEBELIN', manufacturer: null, family: 'Bebé e infantil', subfamily: 'Higiene bebé', pack: '2', genericType: null, officialName: null, officialLaboratory: null },
  { name: 'NUBEL CREMA FACIAL 50 ML 100 G', brand: 'NUBEL', manufacturer: null, family: 'Dermocosmética', subfamily: 'Hidratación facial', pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'ORALIN PASTA DENTAL FRASCO', brand: 'ORALIN', manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'ZYPHOR CREMA FACIAL HIDRATANTE 50 ML', brand: 'ZYPHOR', manufacturer: null, family: 'Dermocosmética', subfamily: 'Hidratación facial', pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'MARCA LIBRE PASTA DENTAL 75 G', brand: null, manufacturer: null, family: 'Salud bucodental', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'CREMA', brand: null, manufacturer: null, family: null, subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'PRODUCTO', brand: null, manufacturer: null, family: null, subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
  { name: 'NUBEL CREMA FACIAL HIDRATANTE 50 ML', brand: 'NUBEL', manufacturer: null, family: null, subfamily: null, pack: null, genericType: null, officialName: 'PARACETAMOL 1 G COMPRIMIDOS', officialLaboratory: 'Laboratorio oficial' },
  { name: 'ORALIN PASTA DENTAL 75 G', brand: 'ORALIN', manufacturer: null, family: null, subfamily: null, pack: null, genericType: null, officialName: 'IBUPROFENO 400 MG COMPRIMIDOS', officialLaboratory: 'Laboratorio oficial' },
  { name: 'Tipo sintético 1 crema de uso interno', brand: null, manufacturer: null, family: null, subfamily: null, pack: null, genericType: 'FF-GEN-001', officialName: null, officialLaboratory: null },
  { name: 'Tipo sintético 2 complemento de archivo', brand: null, manufacturer: null, family: null, subfamily: null, pack: null, genericType: 'FF-GEN-002', officialName: null, officialLaboratory: null },
  { name: 'SANIX APOSITO 10X10 CM', brand: 'SANIX', manufacturer: null, family: 'Equipamiento sanitario', subfamily: null, pack: null, genericType: null, officialName: null, officialLaboratory: null },
];

export function buildSyntheticCatalog(): SyntheticExpectation[] {
  const base = TEMPLATES.flatMap((template) => {
    if (template.name.includes('{size}')) return withSizes(template);
    return [{
      id: '',
      name: template.name,
      brand: template.brand,
      manufacturer: template.manufacturer,
      family: template.family,
      subfamily: template.subfamily,
      quantity: null,
      unit: null,
      format: null,
      pack: template.pack,
      genericType: template.genericType,
      officialName: template.officialName,
      officialLaboratory: template.officialLaboratory,
    }];
  });
  const extra = base
    .filter((row) => row.family && !row.officialName)
    .map((row) => ({ ...row, name: `ENVASE ${row.name}` }));
  return [...base, ...extra].map((row, index) => ({ ...row, id: `SYN-${String(index + 1).padStart(3, '0')}` }));
}

export function syntheticContext(): IntelligenceContext {
  return {
    dictionaries: SYNTHETIC_DICTIONARIES,
    genericTypes: SYNTHETIC_GENERIC_TYPES,
    priorFingerprints: new Set(),
    observedAt: '2026-11-27T12:00:00.000Z',
    dictionaryVersion: 'synthetic-v1',
  };
}

export function syntheticInput(row: SyntheticExpectation): IntelligenceInput {
  return {
    rowIndex: Number(row.id.slice(4)),
    name: row.name,
    cn: null,
    ean: null,
    brand: null,
    manufacturer: row.manufacturer,
    officialName: row.officialName,
    officialLaboratory: row.officialLaboratory,
    sourceName: 'Conjunto sintético B.1.4.1',
    scope: 'global',
  };
}

export function syntheticQuantity(row: SyntheticExpectation): { quantity: string | null; unit: string | null; format: string | null } {
  if (row.format) return { quantity: row.quantity, unit: row.unit, format: row.format };
  if (row.name.includes('10X10 CM')) return { quantity: null, unit: 'CM', format: '10X10 CM' };
  const match = row.name.match(/(\d+(?:[.,]\d+)?)\s*(ML|MG|KG|G|CM|MM|M|COMPRIMIDOS|COMP|UDS|UD|U)\b/i);
  if (!match) return { quantity: null, unit: null, format: null };
  if (row.name.includes('50 ML 100 G')) return { quantity: null, unit: null, format: null };
  const unit = match[2].toUpperCase() === 'UDS' || match[2].toUpperCase() === 'UD' ? 'U' : match[2].toUpperCase();
  return { quantity: match[1], unit, format: `${match[1]} ${unit}` };
}
