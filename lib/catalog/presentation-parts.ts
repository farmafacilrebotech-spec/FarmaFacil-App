/**
 * Separa concentración, dosis, contenido y número de envases o unidades.
 * Solo lee lo escrito. Si hay valores distintos para el mismo dato, lo marca como ambiguo.
 */

const NUMBER = '\\d+(?:[.,]\\d+)?';
const CONCENTRATION = new RegExp(
  `${NUMBER}\\s*(?:mg|mcg|[µμ]g|g|ui|u\\.i\\.)\\s*\\/\\s*(?:${NUMBER}\\s*)?(?:ml|mg|g|l|dosis|h|hora|horas)(?![\\p{L}])`,
  'giu'
);
const PERCENT = new RegExp(`${NUMBER}\\s*%`, 'gu');
const DOSE = new RegExp(`(${NUMBER})\\s*(mg|mcg|[µμ]g|ui)(?![\\p{L}])`, 'giu');
const CONTENT = new RegExp(`(${NUMBER})\\s*(ml|cl|l|kg|gr|g)(?![\\p{L}])`, 'giu');
const UNITS = /(\d+)\s*(comprimidos?|c[aá]psulas?|caps|cps|perlas?|grageas?|sobres?|parches|parche|ap[oó]sitos?|supositorios?|[oó]vulos?|unidades|uds?)(?!\p{L})/giu;
const CONTAINERS = /(\d+)\s*(ampollas?|viales|vial|tubos?|frascos?|envases?|unidosis|monodosis|jeringas?|botes?|botellas?|plumas?)(?!\p{L})/giu;
const BOX = /(?:cajas?|pack|estuches?|envases?)\s+(?:de|con)\s+(\d+)(?!\s*(?:[.,]\d|ml|cl|l|kg|gr|g|mg)(?!\p{L}))/giu;
const TIMES = new RegExp(`(\\d+)\\s*[x×]\\s*(?=${NUMBER}\\s*(?:ml|cl|l|gr|g)(?!\\p{L}))`, 'giu');
const SOLID_DOSE = /(comprimid|c[aá]psula|sobre|grage|supositori)/iu;

export type PresentationParts = {
  concentration: string | null;
  dose: string | null;
  content: string | null;
  /** Comprimidos, cápsulas, parches… */
  units: string | null;
  /** Envases o ampollas de la caja. */
  containers: string | null;
  ambiguous: string[];
};

export function stripConcentrations(text: string): string {
  return text.replace(CONCENTRATION, ' ').replace(PERCENT, ' ');
}

function only(values: string[], label: string, ambiguous: string[]): string | null {
  const distinct = [...new Set(values)];
  if (distinct.length > 1) {
    ambiguous.push(label);
    return null;
  }
  return distinct[0] ?? null;
}

const tidy = (value: string) => value.replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/').trim();

export function parsePresentationParts(raw: string | null | undefined): PresentationParts {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const ambiguous: string[] = [];
  const concentrations = [...(text.match(CONCENTRATION) ?? []), ...(text.match(PERCENT) ?? [])].map((item) => tidy(item).toLowerCase());
  const rest = stripConcentrations(text);
  const pair = (match: RegExpMatchArray) => `${match[1]} ${match[2].toLowerCase().replace(/^gr$/, 'g').replace(/^[µμ]g$/, 'mcg').replace(/^ui$/, 'UI')}`;
  const doses = [...rest.matchAll(DOSE)].map(pair);
  const contents: string[] = [];
  for (const match of rest.matchAll(CONTENT)) {
    const value = pair(match);
    if (/ g$/.test(value) && SOLID_DOSE.test(rest)) doses.push(value);
    else contents.push(value);
  }
  const units = [...rest.matchAll(UNITS)].map((match) => `${match[1]} ${match[2].toLowerCase()}`);
  const containers = [
    ...[...rest.matchAll(CONTAINERS)].map((match) => match[1]),
    ...[...rest.matchAll(BOX)].map((match) => match[1]),
    ...[...rest.matchAll(TIMES)].map((match) => match[1]),
  ];
  return {
    concentration: only(concentrations, 'concentración', ambiguous),
    dose: only(doses, 'dosis', ambiguous),
    content: only(contents, 'contenido', ambiguous),
    units: only(units, 'unidades', ambiguous),
    containers: only(containers, 'envases', ambiguous),
    ambiguous,
  };
}
