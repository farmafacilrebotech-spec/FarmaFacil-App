/**
 * Diccionario comercial inicial de FarmaFácil.
 * Exactos: equivalencias de denominación.
 * Relacionados: recuperación comercial, no equivalencia de producto.
 * No incluye equivalencias terapéuticas ni sustituciones de medicamentos.
 *
 * La carga está aislada para poder sustituirla más adelante por
 * el diccionario aprobado en SuperAdmin, sin cambiar los canales.
 */

export type SynonymKind = 'exact' | 'related';

export type SynonymGroup = {
  id: string;
  kind: SynonymKind;
  family: string;
  terms: string[];
};

export const SEARCH_SYNONYM_GROUPS: SynonymGroup[] = [
  { id: 'lipstick', kind: 'exact', family: 'maquillaje', terms: ['pintalabios', 'lipstick', 'barra de labios', 'barra labial', 'lip permanent'] },
  { id: 'nail-polish', kind: 'exact', family: 'maquillaje', terms: ['pintauñas', 'pintunas', 'esmalte', 'esmalte de uñas', 'esmalte unas', 'laca de uñas'] },
  { id: 'mascara', kind: 'exact', family: 'maquillaje', terms: ['rimel', 'rímel', 'mascara de pestañas', 'máscara de pestañas', 'mascara pestanas'] },
  { id: 'makeup', kind: 'exact', family: 'maquillaje', terms: ['maquillaje', 'cosmetica decorativa', 'make up', 'makeup'] },
  { id: 'condom', kind: 'exact', family: 'salud sexual', terms: ['preservativo', 'preservativos', 'condon', 'condón', 'condones', 'profilactico', 'profiláctico', 'profilacticos'] },
  { id: 'toothpaste', kind: 'exact', family: 'salud bucodental', terms: ['pasta de dientes', 'dentifrico', 'dentífrico', 'pasta dental', 'pasta dentifrica'] },
  { id: 'mouthwash', kind: 'exact', family: 'salud bucodental', terms: ['enjuague bucal', 'colutorio', 'elixir bucal', 'enjuague'] },
  { id: 'oral-category', kind: 'exact', family: 'salud bucodental', terms: ['bucodental', 'salud bucodental', 'higiene bucal', 'dental'] },
  { id: 'hair', kind: 'exact', family: 'cabello', terms: ['pelo', 'cabello', 'capilar'] },
  { id: 'face', kind: 'exact', family: 'cuidado facial', terms: ['cara', 'rostro', 'facial'] },
  { id: 'lenses', kind: 'exact', family: 'optica', terms: ['lentillas', 'lentilla', 'lentes de contacto', 'lente de contacto', 'lentillas de contacto'] },
  { id: 'ointment', kind: 'exact', family: 'botiquin', terms: ['pomada', 'ungüento', 'unguento'] },
  { id: 'antiage', kind: 'exact', family: 'cuidado facial', terms: ['antiedad', 'antiaging', 'anti age', 'antiage', 'anti-edad'] },
  { id: 'shampoo', kind: 'exact', family: 'cabello', terms: ['champu', 'champú', 'shampoo'] },
  { id: 'sunscreen', kind: 'exact', family: 'proteccion solar', terms: ['protector solar', 'fotoprotector', 'crema solar', 'solar'] },
  { id: 'deodorant', kind: 'exact', family: 'higiene personal', terms: ['desodorante', 'deo'] },
  { id: 'diaper', kind: 'exact', family: 'cuidado infantil', terms: ['pañal', 'panal', 'pañales', 'panales'] },
  { id: 'moisturizer', kind: 'exact', family: 'cuidado facial', terms: ['hidratante', 'crema hidratante', 'hidratacion'] },
  { id: 'micellar', kind: 'exact', family: 'cuidado facial', terms: ['agua micelar', 'solucion micelar', 'micelar'] },
  { id: 'serum', kind: 'exact', family: 'cuidado facial', terms: ['serum', 'sérum'] },
  { id: 'cotton', kind: 'exact', family: 'higiene personal', terms: ['bastoncillo', 'bastoncillos', 'bastoncillos oidos'] },
  { id: 'sanitary', kind: 'exact', family: 'higiene intima', terms: ['compresa', 'compresas', 'tampon', 'tampón', 'tampones', 'salvaslip', 'protegeslip'] },
  { id: 'intimate', kind: 'exact', family: 'higiene intima', terms: ['higiene intima', 'higiene íntima', 'gel intimo', 'jabon intimo'] },
  { id: 'body-wash', kind: 'exact', family: 'higiene personal', terms: ['gel de baño', 'gel de bano', 'gel ducha', 'gel de ducha'] },
  { id: 'hand-cream', kind: 'exact', family: 'manos y pies', terms: ['crema de manos', 'crema manos'] },
  { id: 'foot-cream', kind: 'exact', family: 'manos y pies', terms: ['crema de pies', 'crema pies', 'talco pies'] },
  { id: 'vitamin', kind: 'exact', family: 'complementos', terms: ['vitamina', 'vitaminas', 'complemento', 'complementos'] },
  { id: 'nutrition', kind: 'exact', family: 'nutricion', terms: ['nutricion', 'nutrición', 'batido nutricional'] },
  { id: 'sport', kind: 'exact', family: 'deporte', terms: ['deporte', 'deportivo', 'isotonico'] },
  { id: 'ortho', kind: 'exact', family: 'ortopedia', terms: ['ortopedia', 'ortopedico', 'faja', 'muñequera', 'munhequera'] },
  { id: 'glasses', kind: 'exact', family: 'optica', terms: ['gafas', 'gafa', 'anteojos'] },
  { id: 'eye-drops', kind: 'exact', family: 'optica', terms: ['colirio', 'gotas oculares', 'lagrimas artificiales'] },
  { id: 'lens-solution', kind: 'exact', family: 'optica', terms: ['liquido lentillas', 'líquido lentillas', 'solucion lentillas', 'solución lentillas', 'mantenimiento lentillas', 'liquido para lentillas', 'sol unica', 'solucion unica'] },
  { id: 'baby-care', kind: 'exact', family: 'cuidado infantil', terms: ['infantil', 'bebe', 'bebé', 'pediatrico'] },
  { id: 'dermo', kind: 'exact', family: 'dermocosmetica', terms: ['dermocosmetica', 'dermocosmética', 'dermo'] },
  { id: 'body', kind: 'exact', family: 'cuidado corporal', terms: ['corporal', 'cuerpo', 'body'] },
  { id: 'first-aid', kind: 'exact', family: 'botiquin', terms: ['botiquin', 'botiquín', 'aposito', 'tirita', 'tiritas', 'venda'] },
  { id: 'anticellulite', kind: 'exact', family: 'cuidado corporal', terms: ['anticelu', 'anticelulitico', 'anticelulítico', 'anticelulutico', 'anticelulitis'] },
  { id: 'aftershave', kind: 'exact', family: 'higiene personal', terms: ['after shave', 'aftershave', 'aftershave'] },
  { id: 'razor', kind: 'exact', family: 'higiene personal', terms: ['cuchilla', 'cuchillas', 'maquinilla', 'maquinilla de afeitar'] },
  { id: 'cotton-pads', kind: 'exact', family: 'cuidado facial', terms: ['disco desmaquillante', 'discos desmaquillantes'] },
  { id: 'lip-care', kind: 'exact', family: 'cuidado facial', terms: ['protector labial', 'cacao', 'stick labial'] },
  { id: 'hand-sanitizer', kind: 'exact', family: 'higiene personal', terms: ['gel hidroalcoholico', 'gel hidroalcohólico', 'hidroalcoholico'] },
  { id: 'insect', kind: 'exact', family: 'botiquin', terms: ['repelente', 'antimosquitos', 'repelente de insectos'] },
  { id: 'thermometer', kind: 'exact', family: 'botiquin', terms: ['termometro', 'termómetro'] },
  { id: 'pregnancy-test', kind: 'exact', family: 'salud sexual', terms: ['test de embarazo', 'test embarazo'] },
  { id: 'lubricant', kind: 'exact', family: 'salud sexual', terms: ['lubricante', 'lubricante intimo'] },
  { id: 'baby-wipe', kind: 'exact', family: 'cuidado infantil', terms: ['toallita', 'toallitas', 'toallitas infantiles'] },
  { id: 'baby-bottle', kind: 'exact', family: 'cuidado infantil', terms: ['biberon', 'biberón', 'biberones'] },
  { id: 'face-care', kind: 'related', family: 'cuidado facial', terms: ['cuidado facial', 'facial'] },
  { id: 'body-care', kind: 'related', family: 'cuidado corporal', terms: ['cuidado corporal', 'corporal'] },
  { id: 'cream', kind: 'exact', family: 'formas', terms: ['crema', 'cream'] },
  { id: 'gel', kind: 'related', family: 'formas', terms: ['gel'] },
  { id: 'liquid-forms', kind: 'related', family: 'formas', terms: ['liquido', 'líquido', 'solucion', 'solución', 'locion', 'loción', 'fluido'] },
  { id: 'oral-care', kind: 'related', family: 'salud bucodental', terms: ['dientes', 'dental', 'bucal', 'boca', 'encias', 'encias'] },
  { id: 'hair-care', kind: 'related', family: 'cabello', terms: ['pelo', 'cabello', 'capilar', 'champu', 'acondicionador'] },
];

export type LoadedSearchDictionary = {
  exact: Map<string, Set<string>>;
  related: Map<string, Set<string>>;
  groups: SynonymGroup[];
};

function addTerm(map: Map<string, Set<string>>, key: string, value: string) {
  const set = map.get(key) ?? new Set<string>();
  set.add(value);
  map.set(key, set);
}

export function loadSearchDictionary(
  groups: SynonymGroup[] = SEARCH_SYNONYM_GROUPS
): LoadedSearchDictionary {
  const exact = new Map<string, Set<string>>();
  const related = new Map<string, Set<string>>();
  for (const group of groups) {
    const normalized = group.terms.map((term) =>
      term
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
    );
    const target = group.kind === 'exact' ? exact : related;
    for (const term of normalized) {
      if (!term) continue;
      for (const other of normalized) {
        if (other) addTerm(target, term, other);
      }
      const compact = term.replace(/\s+/g, '');
      if (compact !== term) {
        for (const other of normalized) addTerm(target, compact, other);
      }
    }
  }
  return { exact, related, groups };
}

export const DEFAULT_SEARCH_DICTIONARY = loadSearchDictionary();
