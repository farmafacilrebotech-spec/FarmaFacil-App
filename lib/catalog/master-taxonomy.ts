/**
 * Taxonomía del Maestro (100 tipos genéricos) mapeada a las 26 categorías oficiales.
 * No crea categorías ni subcategorías en base de datos.
 */

import { LEGACY_CATEGORY_ALIASES, resolveCategoryLabel } from './taxonomy.ts';

export type MasterTaxonomyEntry = {
  legacyCategory: string;
  category: string;
  categorySlug: string;
  subcategory: string;
  family: string;
};

const MASTER_ROWS: Array<[string, string, string]> = [
  ['Bebé y maternidad', 'Alimentación infantil', 'Biberón'],
  ['Bebé y maternidad', 'Alimentación infantil', 'Chupete'],
  ['Bebé y maternidad', 'Alimentación infantil', 'Tetina de recambio'],
  ['Bebé y maternidad', 'Cambio de pañal', 'Crema para el cambio de pañal'],
  ['Bebé y maternidad', 'Cambio de pañal', 'Pañales'],
  ['Bebé y maternidad', 'Cuidado de la piel', 'Crema hidratante infantil'],
  ['Bebé y maternidad', 'Higiene infantil', 'Bastoncillos infantiles'],
  ['Bebé y maternidad', 'Higiene infantil', 'Champú infantil'],
  ['Bebé y maternidad', 'Higiene infantil', 'Gel de baño infantil'],
  ['Bebé y maternidad', 'Higiene infantil', 'Toallitas infantiles'],
  ['Bebé y maternidad', 'Lactancia', 'Crema para el cuidado del pecho durante la lactancia'],
  ['Bebé y maternidad', 'Lactancia', 'Discos absorbentes de lactancia'],
  ['Bebé y maternidad', 'Maternidad', 'Compresas de maternidad'],
  ['Bienestar y cuidado estacional', 'Cuidado estacional', 'Gel hidroalcohólico para manos'],
  ['Bienestar y cuidado estacional', 'Cuidado estacional', 'Producto para el cuidado de la piel tras picaduras'],
  ['Bienestar y cuidado estacional', 'Cuidado estacional', 'Repelente de insectos infantil'],
  ['Bienestar y cuidado estacional', 'Cuidado estacional', 'Repelente de insectos para adultos'],
  ['Bienestar y cuidado estacional', 'Higiene menstrual', 'Compresas menstruales'],
  ['Bienestar y cuidado estacional', 'Higiene menstrual', 'Copa menstrual'],
  ['Bienestar y cuidado estacional', 'Higiene menstrual', 'Salvaslips'],
  ['Bienestar y cuidado estacional', 'Higiene menstrual', 'Tampones'],
  ['Bienestar y cuidado estacional', 'Salud sexual', 'Lubricante íntimo'],
  ['Bienestar y cuidado estacional', 'Salud sexual', 'Preservativos'],
  ['Cuidado capilar', 'Accesorios', 'Cepillo o peine para el cabello'],
  ['Cuidado capilar', 'Acondicionamiento', 'Acondicionador'],
  ['Cuidado capilar', 'Acondicionamiento', 'Acondicionador sin aclarado'],
  ['Cuidado capilar', 'Acondicionamiento', 'Mascarilla capilar'],
  ['Cuidado capilar', 'Acondicionamiento', 'Sérum o aceite para el cabello'],
  ['Cuidado capilar', 'Champús', 'Champú de uso frecuente'],
  ['Cuidado capilar', 'Champús', 'Champú para cabello graso'],
  ['Cuidado capilar', 'Champús', 'Champú para cabello seco'],
  ['Cuidado capilar', 'Champús', 'Champú para cabello teñido'],
  ['Cuidado corporal e higiene', 'Afeitado', 'Producto cosmético para el cuidado después del afeitado'],
  ['Cuidado corporal e higiene', 'Baño y ducha', 'Aceite de baño o ducha'],
  ['Cuidado corporal e higiene', 'Baño y ducha', 'Gel de ducha de uso diario'],
  ['Cuidado corporal e higiene', 'Baño y ducha', 'Limpiador corporal sin jabón'],
  ['Cuidado corporal e higiene', 'Desodorantes', 'Desodorante en roll-on'],
  ['Cuidado corporal e higiene', 'Desodorantes', 'Desodorante en spray'],
  ['Cuidado corporal e higiene', 'Hidratación corporal', 'Bálsamo corporal'],
  ['Cuidado corporal e higiene', 'Hidratación corporal', 'Crema corporal'],
  ['Cuidado corporal e higiene', 'Hidratación corporal', 'Loción corporal'],
  ['Cuidado corporal e higiene', 'Higiene complementaria', 'Jabón de manos'],
  ['Cuidado corporal e higiene', 'Higiene complementaria', 'Toallitas húmedas de uso general'],
  ['Cuidado corporal e higiene', 'Higiene íntima', 'Producto de higiene íntima de uso externo'],
  ['Cuidado corporal e higiene', 'Higiene íntima', 'Toallitas de higiene íntima'],
  ['Cuidado corporal e higiene', 'Manos y pies', 'Crema de manos'],
  ['Cuidado corporal e higiene', 'Manos y pies', 'Crema para pies'],
  ['Cuidado facial', 'Cuidado cosmético específico', 'Bálsamo labial sin protección solar'],
  ['Cuidado facial', 'Cuidado cosmético específico', 'Contorno de ojos'],
  ['Cuidado facial', 'Cuidado cosmético específico', 'Exfoliante facial suave'],
  ['Cuidado facial', 'Cuidado cosmético específico', 'Sérum facial con vitamina C'],
  ['Cuidado facial', 'Cuidado cosmético específico', 'Sérum facial hidratante'],
  ['Cuidado facial', 'Hidratación facial', 'Hidratante facial de textura ligera'],
  ['Cuidado facial', 'Hidratación facial', 'Hidratante facial de textura rica'],
  ['Cuidado facial', 'Hidratación facial', 'Hidratante facial para piel mixta o grasa'],
  ['Cuidado facial', 'Hidratación facial', 'Hidratante facial para piel sensible'],
  ['Cuidado facial', 'Limpieza facial', 'Aceite o bálsamo limpiador facial'],
  ['Cuidado facial', 'Limpieza facial', 'Agua micelar'],
  ['Cuidado facial', 'Limpieza facial', 'Desmaquillante de ojos'],
  ['Cuidado facial', 'Limpieza facial', 'Limpiador facial para piel mixta o grasa'],
  ['Cuidado facial', 'Limpieza facial', 'Limpiador facial suave para piel normal o seca'],
  ['Cuidado facial', 'Limpieza facial', 'Tónico facial'],
  ['Higiene bucodental', 'Accesorios', 'Irrigador bucal'],
  ['Higiene bucodental', 'Cepillos dentales', 'Cepillo dental manual infantil'],
  ['Higiene bucodental', 'Cepillos dentales', 'Cepillo dental manual para adulto'],
  ['Higiene bucodental', 'Cepillos dentales', 'Recambios para cepillo eléctrico'],
  ['Higiene bucodental', 'Limpieza interdental y complementaria', 'Cepillos interdentales'],
  ['Higiene bucodental', 'Limpieza interdental y complementaria', 'Colutorio de uso diario'],
  ['Higiene bucodental', 'Limpieza interdental y complementaria', 'Hilo dental'],
  ['Higiene bucodental', 'Limpieza interdental y complementaria', 'Limpiador lingual'],
  ['Higiene bucodental', 'Ortodoncia', 'Cera para ortodoncia'],
  ['Higiene bucodental', 'Pastas dentales', 'Pasta dental de uso diario'],
  ['Higiene bucodental', 'Pastas dentales', 'Pasta dental infantil'],
  ['Higiene bucodental', 'Pastas dentales', 'Pasta dental para dientes sensibles'],
  ['Primeros auxilios y cuidado en casa', 'Antisépticos', 'Agua oxigenada de uso cutáneo'],
  ['Primeros auxilios y cuidado en casa', 'Antisépticos', 'Alcohol antiséptico para piel sana'],
  ['Primeros auxilios y cuidado en casa', 'Antisépticos', 'Antiséptico cutáneo de clorhexidina'],
  ['Primeros auxilios y cuidado en casa', 'Antisépticos', 'Antiséptico cutáneo de povidona yodada'],
  ['Primeros auxilios y cuidado en casa', 'Apósitos y curas', 'Apósitos para ampollas'],
  ['Primeros auxilios y cuidado en casa', 'Apósitos y curas', 'Apósitos resistentes al agua'],
  ['Primeros auxilios y cuidado en casa', 'Apósitos y curas', 'Esparadrapo o cinta médica'],
  ['Primeros auxilios y cuidado en casa', 'Apósitos y curas', 'Gasas estériles'],
  ['Primeros auxilios y cuidado en casa', 'Apósitos y curas', 'Tiritas o apósitos adhesivos surtidos'],
  ['Primeros auxilios y cuidado en casa', 'Apósitos y curas', 'Venda elástica'],
  ['Primeros auxilios y cuidado en casa', 'Medición y cuidado en casa', 'Bolsa reutilizable de frío o calor'],
  ['Primeros auxilios y cuidado en casa', 'Medición y cuidado en casa', 'Compresa de frío instantáneo'],
  ['Primeros auxilios y cuidado en casa', 'Medición y cuidado en casa', 'Suero fisiológico en monodosis'],
  ['Primeros auxilios y cuidado en casa', 'Medición y cuidado en casa', 'Termómetro digital'],
  ['Protección solar', 'Después del sol', 'Producto hidratante para después del sol'],
  ['Protección solar', 'Formatos específicos', 'Bálsamo labial con protección solar'],
  ['Protección solar', 'Formatos específicos', 'Protector solar en formato stick'],
  ['Protección solar', 'Formatos específicos', 'Protector solar para el cuero cabelludo o la raya del pelo'],
  ['Protección solar', 'Protección corporal', 'Protector solar corporal en crema o loción'],
  ['Protección solar', 'Protección corporal', 'Protector solar corporal en spray'],
  ['Protección solar', 'Protección corporal', 'Protector solar corporal SPF 30'],
  ['Protección solar', 'Protección facial', 'Protector solar facial con color SPF 50+'],
  ['Protección solar', 'Protección facial', 'Protector solar facial de textura ligera SPF 50+'],
  ['Protección solar', 'Protección facial', 'Protector solar facial de uso diario SPF 50+'],
  ['Protección solar', 'Protección infantil', 'Protector solar infantil en crema o loción'],
  ['Protección solar', 'Protección infantil', 'Protector solar infantil en spray'],
];

function officialCategory(legacy: string): { name: string; slug: string } {
  const slug = LEGACY_CATEGORY_ALIASES[legacy];
  const resolved = resolveCategoryLabel(slug ?? legacy);
  return { name: resolved?.name ?? legacy, slug: resolved?.slug ?? slug ?? legacy };
}

export const MASTER_TAXONOMY: readonly MasterTaxonomyEntry[] = MASTER_ROWS.map(([legacyCategory, subcategory, family]) => {
  const official = officialCategory(legacyCategory);
  return {
    legacyCategory,
    category: official.name,
    categorySlug: official.slug,
    subcategory,
    family,
  };
});

export function foldTaxonomy(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function listMasterSubcategories(categoryNameOrSlug: string): string[] {
  const resolved = resolveCategoryLabel(categoryNameOrSlug);
  const slug = resolved?.slug ?? categoryNameOrSlug;
  const names = new Set<string>();
  for (const entry of MASTER_TAXONOMY) {
    if (entry.categorySlug === slug || entry.category === resolved?.name) names.add(entry.subcategory);
  }
  return [...names];
}

export function listMasterFamilies(categoryNameOrSlug: string, subcategory?: string | null): string[] {
  const resolved = resolveCategoryLabel(categoryNameOrSlug);
  const slug = resolved?.slug ?? categoryNameOrSlug;
  return MASTER_TAXONOMY
    .filter((entry) => entry.categorySlug === slug || entry.category === resolved?.name)
    .filter((entry) => !subcategory || foldTaxonomy(entry.subcategory) === foldTaxonomy(subcategory))
    .map((entry) => entry.family);
}

export function subcategoryBelongsToCategory(category: string | null | undefined, subcategory: string | null | undefined): boolean {
  if (!category?.trim() || !subcategory?.trim()) return false;
  const resolved = resolveCategoryLabel(category);
  if (!resolved) return false;
  const wanted = foldTaxonomy(subcategory);
  return MASTER_TAXONOMY.some((entry) => entry.categorySlug === resolved.slug && foldTaxonomy(entry.subcategory) === wanted)
    || foldTaxonomy(subcategory).length > 0 && listMasterSubcategories(resolved.slug).some((name) => foldTaxonomy(name) === wanted);
}

export function familyBelongsToSubcategory(
  category: string | null | undefined,
  subcategory: string | null | undefined,
  family: string | null | undefined
): boolean {
  if (!family?.trim()) return false;
  return listMasterFamilies(category ?? '', subcategory).some((name) => foldTaxonomy(name) === foldTaxonomy(family));
}

export function findMasterFamily(family: string | null | undefined): MasterTaxonomyEntry | null {
  if (!family?.trim()) return null;
  const wanted = foldTaxonomy(family);
  return MASTER_TAXONOMY.find((entry) => foldTaxonomy(entry.family) === wanted) ?? null;
}
