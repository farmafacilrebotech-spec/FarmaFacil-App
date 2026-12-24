/**
 * Propuesta de taxonomía ampliable del Maestro.
 * No crea categorías definitivas ni escribe en base de datos.
 * Los 100 FF-GEN siguen siendo tipos genéricos de solicitud, no la taxonomía.
 */

import { MASTER_TAXONOMY, foldTaxonomy } from './master-taxonomy.ts';
import {
  FF_TAXONOMY_CATEGORIES,
  LEGACY_CATEGORY_ALIASES,
  listCommercialCategories,
  resolveCategoryLabel,
} from './taxonomy.ts';

export type TaxonomyNodeStatus = 'current' | 'proposed' | 'alias' | 'overlap';

export type ProposedProductType = {
  name: string;
  status: TaxonomyNodeStatus;
  genericTypeId?: string;
};

export type ProposedSubcategory = {
  name: string;
  status: TaxonomyNodeStatus;
  types: ProposedProductType[];
};

export type ProposedCategory = {
  slug: string;
  name: string;
  status: TaxonomyNodeStatus;
  existingSlug?: string;
  notes?: string;
  subcategories: ProposedSubcategory[];
};

export type TaxonomyOverlap = {
  left: string;
  right: string;
  recommendation: string;
};

export type TaxonomyAttribute = {
  id: string;
  name: string;
  required: false;
  examples: string[];
};

export const TAXONOMY_ATTRIBUTES: readonly TaxonomyAttribute[] = [
  { id: 'purpose', name: 'Finalidad', required: false, examples: ['limpieza facial', 'cuidado del cabello'] },
  { id: 'application_zone', name: 'Zona de aplicación', required: false, examples: ['rostro', 'cuero cabelludo', 'manos'] },
  { id: 'audience', name: 'Público destinatario', required: false, examples: ['adulto', 'infantil', 'maternidad'] },
  { id: 'skin_hair_type', name: 'Tipo de piel o cabello', required: false, examples: ['piel mixta o grasa', 'cabello graso'] },
  { id: 'format', name: 'Formato', required: false, examples: ['500 ml', '60 cápsulas'] },
  { id: 'ingredients', name: 'Ingredientes destacados', required: false, examples: ['ácido hialurónico'] },
  { id: 'related_needs', name: 'Necesidades relacionadas', required: false, examples: ['limpieza de ojos y labios'] },
  { id: 'synonyms', name: 'Sinónimos', required: false, examples: ['solución micelar limpiadora'] },
  { id: 'search_terms', name: 'Términos de búsqueda', required: false, examples: ['limpiar la cara'] },
];

export const TAXONOMY_OVERLAPS: readonly TaxonomyOverlap[] = [
  {
    left: 'Higiene bucodental',
    right: 'Salud bucodental',
    recommendation: 'Conservar Salud bucodental y tratar Higiene bucodental como alias.',
  },
  {
    left: 'Bebé y maternidad',
    right: 'Bebé e infantil / Embarazo y maternidad',
    recommendation: 'Conservar las dos categorías actuales y usar Bebé y maternidad como agrupación de búsqueda.',
  },
  {
    left: 'Cuidado de manos y pies',
    right: 'Higiene personal / Manos y pies + Cuidado de los pies',
    recommendation: 'No crear todavía una categoría nueva. Manos permanece en Higiene personal; pies específicos en Cuidado de los pies.',
  },
  {
    left: 'Salud íntima',
    right: 'Sexualidad y salud íntima + Higiene íntima',
    recommendation: 'Conservar Sexualidad y salud íntima. Separar higiene íntima como subcategoría, no como categoría nueva, hasta validación.',
  },
  {
    left: 'Salud sexual',
    right: 'Sexualidad y salud íntima',
    recommendation: 'Mantener Salud sexual como subcategoría existente.',
  },
  {
    left: 'Óptica',
    right: 'Óptica y cuidado ocular',
    recommendation: 'Conservar Óptica y cuidado ocular y tratar Óptica como alias.',
  },
  {
    left: 'Primeros auxilios y botiquín',
    right: 'Botiquín y primeros auxilios',
    recommendation: 'Conservar Botiquín y primeros auxilios.',
  },
  {
    left: 'Accesorios y dispositivos',
    right: 'Equipamiento sanitario',
    recommendation: 'Proponer Accesorios y dispositivos solo como revisión. No duplicar Equipamiento sanitario.',
  },
  {
    left: 'Nutrición',
    right: 'Nutrición y dietética',
    recommendation: 'Conservar Nutrición y dietética y tratar Nutrición como alias.',
  },
  {
    left: 'Higiene íntima',
    right: 'Higiene personal / Higiene íntima',
    recommendation: 'La higiene íntima de uso externo permanece en Higiene personal.',
  },
];

const REQUESTED_ALIASES: Record<string, string> = {
  'Higiene bucodental': 'salud_bucodental',
  Nutrición: 'nutricion_dietetica',
  Deporte: 'deporte_recuperacion',
  'Bebé y maternidad': 'bebe_infantil',
  'Salud íntima': 'sexualidad_salud_intima',
  'Salud sexual': 'sexualidad_salud_intima',
  Óptica: 'optica_cuidado_ocular',
  'Primeros auxilios y botiquín': 'botiquin_primeros_auxilios',
  'Cuidado de manos y pies': 'higiene_personal',
  'Accesorios y dispositivos': 'equipamiento_sanitario',
};

const PROPOSED_SUBCATEGORIES: Array<{ categorySlug: string; name: string; types: string[] }> = [
  { categorySlug: 'dermocosmetica', name: 'Cuidado antiedad', types: ['Crema antiedad', 'Sérum antiedad'] },
  { categorySlug: 'dermocosmetica', name: 'Cuidado post-procedimiento', types: ['Gel post-láser', 'Cuidado post-peeling'] },
  { categorySlug: 'dermocosmetica', name: 'Exfoliación facial', types: ['Exfoliante facial', 'Gel exfoliante'] },
  { categorySlug: 'cuidado_capilar', name: 'Tratamientos del cuero cabelludo', types: ['Loción capilar', 'Tratamiento anticaída tópico'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos para el cabello', types: ['Complemento capilar oral'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos para la piel', types: ['Complemento nutricional para la piel'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos de fotoprotección oral', types: ['Complemento oral de la rutina solar'] },
  { categorySlug: 'vitaminas_complementos', name: 'Vitaminas', types: ['Vitamina D', 'Complejo vitamínico'] },
  { categorySlug: 'vitaminas_complementos', name: 'Minerales', types: ['Magnesio', 'Hierro'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos digestivos', types: ['Complemento digestivo'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos de descanso', types: ['Complemento para el descanso'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos articulares', types: ['Complemento articular'] },
  { categorySlug: 'vitaminas_complementos', name: 'Complementos nutricionales', types: ['Complemento alimenticio de uso general'] },
  { categorySlug: 'nutricion_dietetica', name: 'Nutrición oral', types: ['Batido nutricional'] },
  { categorySlug: 'deporte_recuperacion', name: 'Recuperación muscular', types: ['Gel de recuperación'] },
  { categorySlug: 'optica_cuidado_ocular', name: 'Cuidado de lentillas', types: ['Solución única para lentillas'] },
  { categorySlug: 'ortopedia', name: 'Sujeción y soporte', types: ['Tobillera', 'Rodillera'] },
  { categorySlug: 'equipamiento_sanitario', name: 'Dispositivos de medición', types: ['Tensiómetro', 'Termómetro'] },
];

function currentTypesFor(categorySlug: string, subcategory: string): ProposedProductType[] {
  return MASTER_TAXONOMY
    .filter((entry) => entry.categorySlug === categorySlug && foldTaxonomy(entry.subcategory) === foldTaxonomy(subcategory))
    .map((entry) => ({
      name: entry.family,
      status: 'current' as const,
    }));
}

export function currentTaxonomyTree(): ProposedCategory[] {
  return listCommercialCategories().map((category) => {
    const subNames = [...new Set(MASTER_TAXONOMY.filter((entry) => entry.categorySlug === category.slug).map((entry) => entry.subcategory))];
    return {
      slug: category.slug,
      name: category.name,
      status: 'current' as const,
      subcategories: subNames.map((name) => ({
        name,
        status: 'current' as const,
        types: currentTypesFor(category.slug, name),
      })),
    };
  });
}

export function proposedTaxonomyTree(): ProposedCategory[] {
  const current = currentTaxonomyTree();
  return current.map((category) => {
    const extra = PROPOSED_SUBCATEGORIES.filter((item) => item.categorySlug === category.slug);
    const existing = new Set(category.subcategories.map((item) => foldTaxonomy(item.name)));
    return {
      ...category,
      subcategories: [
        ...category.subcategories,
        ...extra
          .filter((item) => !existing.has(foldTaxonomy(item.name)))
          .map((item) => ({
            name: item.name,
            status: 'proposed' as const,
            types: item.types.map((name) => ({ name, status: 'proposed' as const })),
          })),
      ],
    };
  });
}

export function requestedCategoryMapping(): Array<{ requested: string; existing: string | null; action: string }> {
  const requested = [
    'Dermocosmética',
    'Higiene personal',
    'Higiene bucodental',
    'Cuidado capilar',
    'Protección solar',
    'Vitaminas y complementos alimenticios',
    'Nutrición',
    'Deporte',
    'Bebé y maternidad',
    'Salud íntima',
    'Salud sexual',
    'Óptica',
    'Ortopedia',
    'Primeros auxilios y botiquín',
    'Accesorios y dispositivos',
    'Cuidado de manos y pies',
  ];
  return requested.map((name) => {
    const resolved = resolveCategoryLabel(name) ?? resolveCategoryLabel(REQUESTED_ALIASES[name] ?? '');
    if (name === 'Vitaminas y complementos alimenticios') {
      return { requested: name, existing: 'Vitaminas y complementos', action: 'Conservar la categoría actual y ampliar subcategorías.' };
    }
    if (resolved) {
      return {
        requested: name,
        existing: resolved.name,
        action: resolved.name === name ? 'Conservar.' : 'Conservar la categoría existente y tratar el nombre pedido como alias o agrupación.',
      };
    }
    return { requested: name, existing: null, action: 'Proponer para revisión. No crear todavía.' };
  });
}

export function detectTaxonomyDuplicates(names: string[]): Array<{ left: string; right: string; reason: string }> {
  const hits: Array<{ left: string; right: string; reason: string }> = [];
  for (let i = 0; i < names.length; i += 1) {
    for (let j = i + 1; j < names.length; j += 1) {
      const left = foldTaxonomy(names[i]);
      const right = foldTaxonomy(names[j]);
      if (!left || !right) continue;
      if (left === right) hits.push({ left: names[i], right: names[j], reason: 'Nombre equivalente' });
      else if (left.includes(right) || right.includes(left)) hits.push({ left: names[i], right: names[j], reason: 'Posible equivalencia' });
    }
  }
  return hits;
}

export function searchTaxonomyTree(query: string, tree = proposedTaxonomyTree()): ProposedCategory[] {
  const needle = foldTaxonomy(query);
  if (!needle) return tree;
  return tree
    .map((category) => ({
      ...category,
      subcategories: category.subcategories
        .map((sub) => ({
          ...sub,
          types: sub.types.filter((type) => foldTaxonomy(type.name).includes(needle) || foldTaxonomy(sub.name).includes(needle) || foldTaxonomy(category.name).includes(needle)),
        }))
        .filter((sub) => foldTaxonomy(sub.name).includes(needle) || foldTaxonomy(category.name).includes(needle) || sub.types.length > 0),
    }))
    .filter((category) => foldTaxonomy(category.name).includes(needle) || category.subcategories.length > 0);
}

export function proposedSubcategoryExists(category: string, subcategory: string): boolean {
  const resolved = resolveCategoryLabel(category);
  if (!resolved) return false;
  return proposedTaxonomyTree()
    .find((item) => item.slug === resolved.slug)
    ?.subcategories.some((item) => foldTaxonomy(item.name) === foldTaxonomy(subcategory)) ?? false;
}

export function currentOfficialCategories() {
  return FF_TAXONOMY_CATEGORIES;
}

export function conservationAliases() {
  return LEGACY_CATEGORY_ALIASES;
}

export function genericTypesAreNotTaxonomy(): { genericTypes: number; officialCategories: number; masterFamilies: number } {
  return {
    genericTypes: 100,
    officialCategories: listCommercialCategories().length,
    masterFamilies: MASTER_TAXONOMY.length,
  };
}
