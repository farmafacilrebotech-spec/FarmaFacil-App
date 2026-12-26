/**
 * Correspondencia entre las familias del nomenclátor SNS y el árbol propuesto.
 * Solo calcula. No escribe category_id ni publica referencias.
 * Las familias sin correspondencia clara van a revisión humana.
 */

import { completeTaxonomyRows } from './taxonomy-complete.ts';

const RULES: ReadonlyArray<[RegExp, string]> = [
  [/^TOBILLERA$/, 'Tobillera'],
  [/^RODILLERA$/, 'Rodillera'],
  [/^MUSLERA$/, 'Muslera'],
  [/^CODERA$/, 'Codera'],
  [/^MUÑEQUERA( |$)/, 'Muñequera'],
  [/^BRAGUERO /, 'Braguero'],
  [/^SUSPENSORIO$/, 'Suspensorio'],
  [/^MEDIA CORTA /, 'Media corta de compresión'],
  [/^MEDIA LARGA /, 'Media larga de compresión'],
  [/^MEDIAS? E\.T\. /, 'Panty de compresión'],
  [/^CALCETIN ELASTICO TERAPEUTICO$/, 'Calcetín elástico terapéutico'],
  [/^APOSITO ESTERIL$/, 'Apósito estéril'],
  [/^GASA ESTERIL /, 'Gasas estériles'],
  [/^GASA .*NO ESTERIL$/, 'Gasas no estériles'],
  [/^VENDA DE (MALLA|GASA) HIDROFILA/, 'Venda de gasa o malla'],
  [/^VENDA (DE GASA )?ELASTICA/, 'Venda elástica'],
  [/^ALGODON /, 'Algodón'],
  [/^ESPARADRAPO( |$)/, 'Esparadrapo o cinta médica'],
  [/^PARCHES OCULARES$/, 'Parche ocular'],
  [/^ABSORB INC ORINA .*RECT$/, 'Absorbente rectangular'],
  [/^ABSORB INC ORINA DIA ANAT$/, 'Absorbente anatómico de día'],
  [/^ABSORB INC ORINA (SUP-)?NOC +ANAT$/, 'Absorbente anatómico de noche'],
  [/^SONDA VESICAL /, 'Sonda vesical'],
  [/^SONDA (RECTAL|GASTRICA)$/, 'Sonda rectal o gástrica'],
  [/^COLECTOR BOLSA RECOG/, 'Colector de orina'],
  [/^BOLSAS RECOGIDA ORINA/, 'Bolsa de recogida de orina'],
  [/^(SIST INC ORINA OCLUSIVO HOMBRE|OBTURADOR ANAL)$/, 'Dispositivo oclusivo de incontinencia'],
  [/^BOLSAS (COLOST|ILEOST|UROST) /, 'Bolsa de ostomía'],
  [/^APOSITOS B OSTOM /, 'Apósito o placa para bolsa de ostomía'],
  [/^(CINTURON|SOPORTE CINTURON|PINZAS|FUNDA) OSTOMIA$|^FILTROS COLOSTOMIA$|^GELIFICADOR BOLSAS ILEOSTOMIA$/, 'Accesorio de ostomía'],
  [/^(ACCES )?SIST IRRIG COLOST$|^SIST COLOST CONTINENTE /, 'Irrigación y continencia de colostomía'],
  [/^CANULA (TRAQUEOT|LARINGECTOMIA)/, 'Cánula de traqueotomía o laringectomía'],
  [/^(APOSITOS ADHESIVOS )?FILTROS LARINGECTOMIA$/, 'Filtro o apósito de laringectomía'],
  [/^CAMARA INHALACION$/, 'Cámara de inhalación'],
];

export type SnsFamilyMatch = { id: string; category: string; subcategory: string; productType: string };

export function matchSnsFamily(family: string | null | undefined): SnsFamilyMatch | null {
  const value = (family ?? '').trim().toUpperCase();
  const types = new Set(RULES.filter(([pattern]) => pattern.test(value)).map(([, type]) => type));
  if (types.size !== 1) return null;
  const [type] = types;
  const row = completeTaxonomyRows().find((item) => item.productType === type);
  return row ? { id: row.id, category: row.category, subcategory: row.subcategory, productType: row.productType } : null;
}
