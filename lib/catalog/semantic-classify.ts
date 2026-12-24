/**
 * Clasificación semántica conjunta: identidad, nombre, descripción, finalidad,
 * presentación, marca y gama. Evita coincidencias aisladas de palabras.
 */

import { findMasterFamily, foldTaxonomy, subcategoryBelongsToCategory } from './master-taxonomy.ts';
import { resolveCategoryLabel } from './taxonomy.ts';

export type SemanticProductInput = {
  name?: string | null;
  description?: string | null;
  brand?: string | null;
  format?: string | null;
  purpose?: string | null;
  range?: string | null;
};

export type SemanticClassification = {
  category: string | null;
  subcategory: string | null;
  family: string | null;
  categoryProposal: string | null;
  subcategoryProposal: string | null;
  familyProposal: string | null;
  origin: string;
  confidence: number;
  evidence: string;
};

type Rule = {
  category: string;
  subcategory: string | null;
  family: string | null;
  familyProposal?: string | null;
  subcategoryProposal?: string | null;
  confidence: number;
  evidence: string;
  identity: RegExp;
  unless?: RegExp;
};

const ORAL = /\b(capsulas?|caps|cps|comprimidos?|perlas|sobres|viales orales|uso oral|via oral|complemento)\b/;
const TOPICAL_SOLAR = /\b(spf|fps|protector solar|fotoprotector|sun protector|after sun|despues del sol)\b/;

const RULES: Rule[] = [
  {
    category: 'Vitaminas y complementos',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Complementos para el cabello',
    familyProposal: 'Complemento capilar oral',
    confidence: 0.9,
    evidence: 'Complemento oral con finalidad capilar documentada',
    identity: /\b((capsulas?|caps|cps|comprimidos?|complemento).{0,40}(cabello|capilar|hair)|(cabello|capilar|hair).{0,40}(capsulas?|caps|cps|complemento))\b/,
  },
  {
    category: 'Vitaminas y complementos',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Complementos de fotoprotección oral',
    familyProposal: 'Complemento oral de la rutina solar',
    confidence: 0.88,
    evidence: 'Complemento oral de la rutina de fotoprotección; no es un protector tópico',
    identity: /\b((capsulas?|caps|cps|complemento).{0,48}(proteccion|fotoproteccion|solar)|(proteccion|fotoproteccion).{0,24}(capsulas?|caps|cps))\b/,
    unless: TOPICAL_SOLAR,
  },
  {
    category: 'Vitaminas y complementos',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Complementos para la piel',
    familyProposal: 'Complemento nutricional para la piel',
    confidence: 0.86,
    evidence: 'Complemento oral con finalidad cutánea documentada',
    identity: /\b((capsulas?|caps|cps|polvos?|complemento).{0,48}(piel|skin)|(piel|skin cell).{0,32}(capsulas?|caps|polvos?|complemento))\b/,
    unless: /\b(gel|crema|serum|locion|emulsion|post laser)\b/,
  },
  {
    category: 'Vitaminas y complementos',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Complementos nutricionales',
    confidence: 0.9,
    evidence: 'Presentación oral o complemento alimenticio',
    identity: ORAL,
    unless: /\b(champu|crema|gel|serum|locion|emulsion|protector solar|spf)\b/,
  },
  {
    category: 'Protección solar',
    subcategory: 'Protección infantil',
    family: 'Protector solar infantil en crema o loción',
    confidence: 0.92,
    evidence: 'Fotoprotector infantil tópico',
    identity: /\b(protector solar infantil|solar infantil|spf.{0,12}(infantil|bebe|ninos)|(infantil|bebe|ninos).{0,12}(spf|solar))\b/,
    unless: ORAL,
  },
  {
    category: 'Protección solar',
    subcategory: 'Protección facial',
    family: 'Protector solar facial de uso diario SPF 50+',
    confidence: 0.93,
    evidence: 'Fotoprotector facial tópico',
    identity: /\b((protector solar|fotoprotector|sun protector).{0,24}facial|facial.{0,24}(spf|protector solar|fotoprotector|sun protector)|spf.{0,16}facial)\b/,
    unless: ORAL,
  },
  {
    category: 'Protección solar',
    subcategory: 'Protección corporal',
    family: 'Protector solar corporal en crema o loción',
    confidence: 0.9,
    evidence: 'Fotoprotector corporal tópico',
    identity: /\b((protector solar|fotoprotector).{0,24}(corporal|body)|spf.{0,16}(corporal|body))\b/,
    unless: ORAL,
  },
  {
    category: 'Protección solar',
    subcategory: 'Protección facial',
    family: 'Protector solar facial de uso diario SPF 50+',
    confidence: 0.86,
    evidence: 'Fotoprotector tópico con SPF',
    identity: TOPICAL_SOLAR,
    unless: ORAL,
  },
  {
    category: 'Protección solar',
    subcategory: 'Después del sol',
    family: 'Producto hidratante para después del sol',
    confidence: 0.88,
    evidence: 'Cuidado after sun',
    identity: /\b(after sun|despues del sol)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Limpieza facial',
    family: 'Agua micelar',
    confidence: 0.96,
    evidence: 'Identidad de agua micelar o solución micelar limpiadora',
    identity: /\b(agua micelar|solucion micelar|micellar water|agua de limpieza micelar)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Limpieza facial',
    family: 'Desmaquillante de ojos',
    confidence: 0.9,
    evidence: 'Desmaquillante de ojos como producto',
    identity: /\b(desmaquillante (de )?ojos|desmaquillante ocular)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Cuidado cosmético específico',
    family: 'Bálsamo labial sin protección solar',
    confidence: 0.92,
    evidence: 'Producto labial identificado en el nombre',
    identity: /\b(balsamo labial| cacao labial|stick labial|protector labial|cacao de labios)\b/,
    unless: TOPICAL_SOLAR,
  },
  {
    category: 'Protección solar',
    subcategory: 'Formatos específicos',
    family: 'Bálsamo labial con protección solar',
    confidence: 0.92,
    evidence: 'Bálsamo labial con fotoprotección',
    identity: /\b(balsamo labial|stick labial).{0,20}(spf|solar)|(spf|solar).{0,20}(balsamo labial|labial)\b/,
  },
  {
    category: 'Higiene personal',
    subcategory: 'Manos y pies',
    family: 'Crema de manos',
    confidence: 0.94,
    evidence: 'Crema o cuidado de manos',
    identity: /\b(crema de manos|cuidado de manos|hand cream|manos y unas)\b/,
  },
  {
    category: 'Higiene personal',
    subcategory: 'Manos y pies',
    family: 'Crema para pies',
    confidence: 0.92,
    evidence: 'Cuidado de pies',
    identity: /\b(crema (de |para )?pies|talones|foot cream)\b/,
  },
  {
    category: 'Cuidado capilar',
    subcategory: 'Champús',
    family: 'Champú para cabello graso',
    confidence: 0.93,
    evidence: 'Champú anticaspa o para cabello graso',
    identity: /\b(champu|shampoo).{0,24}(antiseborre|graso|caspa|seborre)|((antiseborre|caspa).{0,16}(champu|shampoo))\b/,
    unless: ORAL,
  },
  {
    category: 'Cuidado capilar',
    subcategory: 'Champús',
    family: 'Champú de uso frecuente',
    confidence: 0.92,
    evidence: 'Champú identificado en el nombre',
    identity: /\b(champu|shampoo)\b/,
    unless: ORAL,
  },
  {
    category: 'Cuidado capilar',
    subcategory: 'Acondicionamiento',
    family: 'Acondicionador',
    confidence: 0.9,
    evidence: 'Acondicionador capilar',
    identity: /\b(acondicionador|suavizante capilar|mascarilla capilar)\b/,
    unless: ORAL,
  },
  {
    category: 'Cuidado capilar',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Tratamientos del cuero cabelludo',
    familyProposal: 'Loción capilar',
    confidence: 0.86,
    evidence: 'Loción o tratamiento tópico del cuero cabelludo; no es un acondicionador',
    identity: /\b(locion (capilar|anticaida)|tratamiento capilar|serum capilar|aceite capilar|caida del cabello|reactive hair|hair lotion|cuero cabelludo)\b/,
    unless: ORAL,
  },
  {
    category: 'Higiene personal',
    subcategory: 'Higiene íntima',
    family: 'Producto de higiene íntima de uso externo',
    confidence: 0.9,
    evidence: 'Higiene íntima de uso externo',
    identity: /\b(higiene intima|gel intimo|zona intima)\b/,
  },
  {
    category: 'Higiene personal',
    subcategory: 'Hidratación corporal',
    family: 'Bálsamo corporal',
    confidence: 0.9,
    evidence: 'Bálsamo o hidratante corporal',
    identity: /\b(balsamo corporal|body balm|hidratante corporal|crema corporal|locion corporal|body lotion)\b/,
  },
  {
    category: 'Higiene personal',
    subcategory: 'Baño y ducha',
    family: 'Gel de ducha de uso diario',
    confidence: 0.88,
    evidence: 'Gel de baño o ducha',
    identity: /\b(gel de ducha|gel de bano|body wash)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Limpieza facial',
    family: 'Limpiador facial suave para piel normal o seca',
    confidence: 0.9,
    evidence: 'Gel o leche limpiadora facial',
    identity: /\b(gel limpiador|cleansing gel|leche limpiadora|limpiador facial|espuma limpiadora|cleansing foam)\b/,
    unless: /\b(corporal|body|intimo|manos|ducha)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Limpieza facial',
    family: 'Tónico facial',
    confidence: 0.9,
    evidence: 'Tónico o discos impregnados faciales',
    identity: /\b(tonico facial|tonic pads|sebum control pads|discos impregnados)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Cuidado cosmético específico',
    family: 'Exfoliante facial suave',
    subcategoryProposal: 'Exfoliación facial',
    confidence: 0.9,
    evidence: 'Exfoliante o scrub facial',
    identity: /\b(exfoliante facial|pure scrub|facial scrub|scrub facial|gel exfoliante)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Cuidado cosmético específico',
    family: 'Contorno de ojos',
    confidence: 0.9,
    evidence: 'Contorno de ojos',
    identity: /\b(contorno de ojos|eye contour|eye cream)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Cuidado cosmético específico',
    family: 'Sérum facial hidratante',
    confidence: 0.9,
    evidence: 'Sérum o concentrado facial',
    identity: /\b(serum|concentrado hidratante|ampollas|hialuronico|acido hialuronico)\b/,
    unless: /\b(capilar|cabello|corporal)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Hidratación facial',
    family: 'Hidratante facial de textura rica',
    confidence: 0.9,
    evidence: 'Crema de noche o hidratante facial rico',
    identity: /\b(crema de noche|night cream|crema nutritiva facial)\b/,
    unless: /\b(manos|corporal|pies)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Hidratación facial',
    family: 'Hidratante facial para piel mixta o grasa',
    confidence: 0.88,
    evidence: 'Hidratante o emulsión para piel mixta o grasa',
    identity: /\b((crema|emulsion|hidratante).{0,24}(mixta|grasa|seboreg)|seboregulating|piel mixta o grasa)\b/,
    unless: /\b(champu|cabello|corporal)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Hidratación facial',
    family: 'Hidratante facial para piel sensible',
    confidence: 0.86,
    evidence: 'Cuidado hidratante para piel sensible',
    identity: /\b((crema|cuidado|hidratante|nutrition).{0,24}sensible|piel sensible)\b/,
    unless: /\b(champu|corporal|bebe)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Cuidado post-procedimiento',
    familyProposal: 'Gel post-láser',
    confidence: 0.88,
    evidence: 'Cuidado de la piel tras un procedimiento; no es un hidratante genérico',
    identity: /\b(post laser|post-laser|gel post laser|tras el laser)\b/,
  },
  {
    category: 'Dermocosmética',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Cuidado antiedad',
    familyProposal: 'Crema antiedad',
    confidence: 0.88,
    evidence: 'Crema orientada a los signos de la edad según nombre o descripción',
    identity: /\b(age control|antiedad|anti edad|signos de la edad|antiaging|anti aging)\b/,
    unless: ORAL,
  },
  {
    category: 'Dermocosmética',
    subcategory: 'Hidratación facial',
    family: 'Hidratante facial de textura ligera',
    confidence: 0.84,
    evidence: 'Crema, emulsión o gel hidratante facial',
    identity: /\b(crema (facial|hidratante|de dia|equal)|hidratante facial|emulsion hidratante)\b/,
    unless: /\b(manos|corporal|pies|capilar|age control|antiedad|post laser)\b/,
  },
  {
    category: 'Salud bucodental',
    subcategory: 'Pastas dentales',
    family: 'Pasta dental de uso diario',
    confidence: 0.92,
    evidence: 'Higiene bucodental',
    identity: /\b(pasta dental|dentifrico|colutorio|cepillo dental)\b/,
  },
  {
    category: 'Bebé e infantil',
    subcategory: 'Higiene infantil',
    family: 'Champú infantil',
    confidence: 0.9,
    evidence: 'Higiene infantil',
    identity: /\b(champu infantil|gel de bano infantil|toallitas infantiles|panales)\b/,
  },
  {
    category: 'Descanso y bienestar',
    subcategory: null,
    family: null,
    subcategoryProposal: 'Descanso',
    confidence: 0.82,
    evidence: 'Producto destinado al descanso o al sueño',
    identity: /\b(melatonina|infusion para dormir|ayuda para el sueno|producto para dormir)\b/,
    unless: /\b(crema de noche|night cream)\b/,
  },
  {
    category: 'Embarazo y maternidad',
    subcategory: null,
    family: null,
    confidence: 0.84,
    evidence: 'Producto orientado a menopausia o sofocos',
    identity: /\b(menopausia|sofocos?)\b/,
  },
  {
    category: 'Salud digestiva',
    subcategory: null,
    family: null,
    confidence: 0.8,
    evidence: 'Producto de uso digestivo documentado',
    identity: /\b(digestiv[oa]|salud digestiva|reflujo)\b/,
  },
];

function haystack(input: SemanticProductInput): { identity: string; full: string } {
  const identity = foldTaxonomy([input.name, input.format, input.brand, input.range].filter(Boolean).join(' '));
  const full = foldTaxonomy([input.name, input.format, input.brand, input.range, input.purpose, input.description].filter(Boolean).join(' '));
  return { identity, full };
}

function applyRule(rule: Rule, identity: string, full: string): boolean {
  if (rule.unless?.test(identity)) return false;
  if (rule.identity.test(identity)) return true;
  if (rule.identity.test(full) && /\b(menopausia|sofocos?|digestiv[oa]|complemento|capsulas?|caps|cps|perlas|polvos?|balsamo corporal|hidratante corporal|concentrado hidratante|hialuronico|agua micelar|post laser|age control|antiedad|reactive hair|cuero cabelludo)\b/.test(full)) return true;
  if (rule.identity === ORAL && ORAL.test(full) && !TOPICAL_SOLAR.test(identity) && /\b(complemento|capsulas?|caps|cps|perlas|polvos?|uso oral)\b/.test(full)) {
    return true;
  }
  return false;
}

export function classifyProductSemantics(input: SemanticProductInput): SemanticClassification {
  const { identity, full } = haystack(input);
  const empty: SemanticClassification = {
    category: null,
    subcategory: null,
    family: null,
    categoryProposal: null,
    subcategoryProposal: null,
    familyProposal: null,
    origin: 'Sin evidencia suficiente de identidad',
    confidence: 0,
    evidence: '',
  };
  if (!identity && !full) return empty;

  for (const rule of RULES) {
    if (!applyRule(rule, identity, full)) continue;
    const resolved = resolveCategoryLabel(rule.category);
    const category = resolved?.name ?? rule.category;
    let subcategory = rule.subcategory;
    if (subcategory && !subcategoryBelongsToCategory(category, subcategory)) {
      subcategory = null;
    }
    const family = rule.family && findMasterFamily(rule.family) ? rule.family : rule.family;
    return {
      category,
      subcategory,
      family: family ?? null,
      categoryProposal: null,
      subcategoryProposal: rule.subcategoryProposal ?? (subcategory ? null : null),
      familyProposal: rule.familyProposal ?? (family ? null : null),
      origin: rule.evidence,
      confidence: rule.confidence,
      evidence: rule.evidence,
    };
  }

  if (
    /\b(crema|serum|emulsion|hidratante)\b/.test(full)
    && /\b(rostro|facial|piel)\b/.test(full)
    && !/\b(manos|corporal|pies|capsulas?|caps|complemento)\b/.test(identity)
    && !ORAL.test(identity)
  ) {
    return {
      category: 'Dermocosmética',
      subcategory: 'Hidratación facial',
      family: 'Hidratante facial de textura ligera',
      categoryProposal: null,
      subcategoryProposal: null,
      familyProposal: null,
      origin: 'Crema o emulsión de uso facial según nombre y finalidad',
      confidence: 0.78,
      evidence: 'Crema o emulsión de uso facial según nombre y finalidad',
    };
  }

  return empty;
}

export function classifyFromLiteralText(text: string): { category: string | null; subcategory: string | null } {
  const classified = classifyProductSemantics({ name: text, description: text });
  return { category: classified.category, subcategory: classified.subcategory };
}

export function readableSubcategory(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const folded = foldTaxonomy(value);
  const aliases: Record<string, string> = {
    'cuidado labial': 'Cuidado cosmético específico',
    'hidratacion facial': 'Hidratación facial',
    'hidratacion corporal': 'Hidratación corporal',
    champu: 'Champús',
    fotoproteccion: 'Protección facial',
    'limpieza facial': 'Limpieza facial',
  };
  return aliases[folded] ?? value.replace(/-/g, ' ');
}
