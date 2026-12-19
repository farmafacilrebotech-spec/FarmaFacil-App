/**
 * Resolución visual de productos del catálogo (solo UI).
 *
 * Prioridad:
 * 1. Imagen específica del producto.
 * 2. Ilustración genérica del tipo/formato.
 * 3. Ilustración de su categoría.
 * 4. Icono genérico neutro.
 *
 * No escribe en BD. No inventa fotos de producto.
 */

import { resolveMasterCategoryIcon } from './category-icons.ts';
import { resolveCatalogCategoryIcon } from './taxonomy.ts';

const FORMATS_BASE = '/images/catalog-proposal/formats';
const PLACEHOLDER_SRC = `${FORMATS_BASE}/placeholder-producto.svg`;

export type ProductIllustrationKind =
  | 'product'
  | 'format'
  | 'category'
  | 'placeholder';

export type ProductIllustration = {
  src: string;
  kind: ProductIllustrationKind;
  /** Identificador estable del recurso (slug de archivo o categoría). */
  slug: string;
};

export type CategoryIllustrationFallback = {
  src: string;
  slug: string;
} | null;

type FormatRule = {
  slug: string;
  needles: readonly string[];
};

/**
 * Reglas de formato ordenadas de más específicas a más genéricas.
 * La coincidencia exige la frase completa, no un fragmento interno.
 */
const FORMAT_RULES: readonly FormatRule[] = [
  { slug: 'termometro', needles: ['termómetro', 'termometro'] },
  { slug: 'bastoncillos', needles: ['bastoncillo', 'bastoncillos'] },
  {
    slug: 'balsamo-labial',
    needles: ['bálsamo labial', 'balsamo labial'],
  },
  { slug: 'biberon', needles: ['biberón', 'biberon', 'tetina'] },
  { slug: 'chupete', needles: ['chupete'] },
  {
    slug: 'crema',
    needles: [
      'crema corporal',
      'crema de manos',
      'crema hidratante',
      'crema para',
      'crema facial',
      'crema',
    ],
  },
  { slug: 'panal', needles: ['pañal', 'panal', 'pañales', 'panales'] },
  {
    slug: 'toallitas',
    needles: ['toallitas infantiles', 'toallitas húmedas', 'toallitas humedas', 'toallitas'],
  },
  {
    slug: 'aposito-venda',
    needles: [
      'apósito',
      'aposito',
      'apósitos',
      'apositos',
      'venda',
      'gasa',
      'gasas',
      'esparadrapo',
      'tirita',
      'tiritas',
    ],
  },
  {
    slug: 'cepillo-bucodental',
    needles: [
      'cepillo dental',
      'cepillo interdental',
      'cepillos interdentales',
      'cepillo de dientes',
      'cepillo de ensayo',
      'recambios para cepillo',
    ],
  },
  {
    slug: 'higiene-bucal',
    needles: [
      'colutorio',
      'pasta dental',
      'pasta dentífrica',
      'pasta dentifrica',
      'irrigador bucal',
      'limpiador lingual',
      'cera para ortodoncia',
    ],
  },
  {
    slug: 'higiene-menstrual',
    needles: [
      'higiene menstrual',
      'compresa menstrual',
      'compresas menstruales',
      'compresa higienica',
      'compresas de maternidad',
      'salvaslip',
      'salvaslips',
      'tampon',
      'tampón',
      'tampones',
      'copa menstrual',
    ],
  },
  { slug: 'spray', needles: ['spray', 'aerosol'] },
  {
    slug: 'comprimidos',
    needles: ['efervescente', 'efervescentes'],
  },
  {
    slug: 'colirio',
    needles: ['colirio', 'gotas oftálmicas', 'gotas oftalmicas', 'cuidado ocular'],
  },
  {
    slug: 'cuidado-auditivo',
    needles: ['gotas óticas', 'gotas oticas', 'tapones oídos', 'tapones oidos', 'cuidado auditivo'],
  },
  {
    slug: 'gotas',
    needles: ['gotas orales', 'gotas nasales', 'gotas'],
  },
  {
    slug: 'capsulas',
    needles: ['cápsula', 'capsula', 'cápsulas', 'capsulas'],
  },
  {
    slug: 'comprimidos',
    needles: ['comprimido', 'comprimidos', 'pastilla', 'pastillas'],
  },
  { slug: 'ampollas', needles: ['ampolla', 'ampollas', 'monodosis'] },
  { slug: 'jarabe', needles: ['jarabe'] },
  {
    slug: 'dosificador',
    needles: ['sérum', 'serum', 'dosificador', 'pump'],
  },
  {
    slug: 'pomada',
    needles: ['pomada', 'bálsamo corporal', 'balsamo corporal'],
  },
  {
    slug: 'tubo',
    needles: ['tubo', 'gel facial', 'gel dental'],
  },
  {
    slug: 'desodorante',
    needles: ['desodorante'],
  },
  { slug: 'jabon', needles: ['jabón', 'jabon'] },
  {
    slug: 'botella',
    needles: [
      'champú',
      'champu',
      'agua micelar',
      'tónico',
      'tonico',
      'aceite',
      'loción',
      'locion',
      'gel de baño',
      'gel de ducha',
      'colonia',
      'enjuague',
      'elixir',
      'solucion oral',
      'solución oral',
      'suspension oral',
      'suspensión oral',
      'agua oxigenada',
      'alcohol antiséptico',
      'alcohol antiseptico',
      'antiséptico',
      'antiseptico',
      'limpiador',
      'hidroalcohólico',
      'hidroalcoholico',
      'repelente',
    ],
  },
  {
    slug: 'bote',
    needles: ['protector solar'],
  },
  {
    slug: 'bote',
    needles: [
      'hidratante facial',
      'mascarilla',
      'exfoliante',
      'tarro',
      'bote',
      'contorno de ojos',
    ],
  },
  {
    slug: 'panuelos',
    needles: ['pañuelo', 'panuelo', 'pañuelos', 'panuelos'],
  },
  {
    slug: 'caja',
    needles: ['preservativo', 'preservativos', 'kit', 'caja', 'barrita', 'barritas'],
  },
  {
    slug: 'cuidado-infantil',
    needles: ['lactancia', 'leche infantil', 'papilla'],
  },
  {
    slug: 'aparato-cuidado',
    needles: [
      'aparato',
      'nebulizador',
      'inhalador',
      'humidificador',
      'irrigador',
      'bolsa reutilizable',
      'compresa de frío',
      'compresa de frio',
    ],
  },
  {
    slug: 'cuidado-ocular',
    needles: ['ocular', 'lentillas', 'lágrimas', 'lagrimas'],
  },
] as const;

/** Formas farmacéuticas: nunca ilustrar con pañal/biberón aunque diga «infantil». */
const PHARMA_FORM_BLOCK_INFANTIL_RE =
  /\b(jarabe|gotas|comprimidos?|capsulas?|suspension|solucion|inyectable|crema|pomada|gel|colirio)\b/i;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function haystack(input: {
  name: string;
  category: string | null;
  subcategory: string | null;
}): string {
  return normalize(
    [input.name, input.subcategory ?? '', input.category ?? ''].join(' ')
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasPhrase(text: string, needle: string): boolean {
  const n = normalize(needle).trim();
  if (!n) return false;
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(n)}(?:$|[^a-z0-9])`);
  return pattern.test(text);
}

function matchFormatSlug(text: string): string | null {
  const blocksInfantilArt = PHARMA_FORM_BLOCK_INFANTIL_RE.test(text);
  for (const rule of FORMAT_RULES) {
    if (rule.slug === 'cuidado-infantil' && blocksInfantilArt) {
      continue;
    }
    if (rule.slug === 'biberon' && blocksInfantilArt) {
      continue;
    }
    if (rule.slug === 'jabon' && hasPhrase(text, 'sin jabon')) {
      continue;
    }
    for (const needle of rule.needles) {
      if (hasPhrase(text, needle)) {
        return rule.slug;
      }
    }
  }
  return null;
}

export function resolveProductIllustration(
  input: {
    name: string;
    category: string | null;
    subcategory: string | null;
    imageUrl?: string | null;
  },
  categoryFallback: CategoryIllustrationFallback = null
): ProductIllustration {
  const specific = input.imageUrl?.trim();
  if (specific) {
    return {
      src: specific,
      kind: 'product',
      slug: 'product-image',
    };
  }

  const text = haystack(input);
  const formatSlug = matchFormatSlug(text);
  if (formatSlug) {
    return {
      src: `${FORMATS_BASE}/${formatSlug}.svg`,
      kind: 'format',
      slug: formatSlug,
    };
  }

  if (categoryFallback?.src) {
    return {
      src: categoryFallback.src,
      kind: 'category',
      slug: categoryFallback.slug,
    };
  }

  return {
    src: PLACEHOLDER_SRC,
    kind: 'placeholder',
    slug: 'placeholder-producto',
  };
}

const VISUAL_CATEGORY_ALIASES: Record<string, string> = {
  fotoproteccion: 'Protección solar',
  'primeros auxilios': 'Botiquín y primeros auxilios',
  bebe: 'Bebé e infantil',
  'higiene bucal': 'Salud bucodental',
  'cuidado corporal': 'Higiene personal',
  'higiene corporal': 'Higiene personal',
  higiene: 'Higiene personal',
  'higiene intima': 'Sexualidad y salud íntima',
  complementos: 'Vitaminas y complementos',
  nutricion: 'Nutrición y dietética',
  'cuidado estacional': 'Repelentes y protección',
  'material sanitario': 'Equipamiento sanitario',
};

function resolveVisualCategoryIcon(category: string | null) {
  const direct =
    resolveCatalogCategoryIcon(category) ?? resolveMasterCategoryIcon(category);
  if (direct) return direct;
  if (!category?.trim()) return null;
  const alias = VISUAL_CATEGORY_ALIASES[normalize(category)];
  if (!alias) return null;
  return (
    resolveCatalogCategoryIcon(alias) ?? resolveMasterCategoryIcon(alias)
  );
}

/** Misma fuente visual para catálogo, ficha, kiosko e historial. */
export function resolveCatalogProductVisual(input: {
  name: string;
  category: string | null;
  subcategory: string | null;
  imageUrl?: string | null;
}): ProductIllustration {
  const categoryIcon = resolveVisualCategoryIcon(input.category);
  return resolveProductIllustration(
    input,
    categoryIcon
      ? { src: categoryIcon.iconSrc, slug: categoryIcon.slug }
      : null
  );
}

/** Inventario de apoyo (UI/tests): recursos format disponibles. */
export const PRODUCT_FORMAT_SLUGS: readonly string[] = FORMAT_RULES.map(
  (r) => r.slug
).filter((slug, index, all) => all.indexOf(slug) === index);

export const PRODUCT_ILLUSTRATION_PLACEHOLDER = PLACEHOLDER_SRC;

export function countIllustrationCoverage(
  items: readonly {
    name: string;
    category: string | null;
    subcategory: string | null;
  }[],
  resolveCategory: (
    category: string | null
  ) => CategoryIllustrationFallback
): { format: number; category: number; placeholder: number; total: number } {
  let format = 0;
  let category = 0;
  let placeholder = 0;
  for (const item of items) {
    const kind = resolveProductIllustration(
      item,
      resolveCategory(item.category)
    ).kind;
    if (kind === 'format') format += 1;
    else if (kind === 'category') category += 1;
    else placeholder += 1;
  }
  return { format, category, placeholder, total: items.length };
}
