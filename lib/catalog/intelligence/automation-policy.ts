import type { CatalogProposal, IntelligenceAttribute } from './schema.ts';

export const FLOW_STEPS = [
  'lectura',
  'fuente-y-derechos',
  'mapeo',
  'identificadores',
  'contraste-maestro',
  'recuperacion-validada',
  'reglas-y-diccionarios',
  'cache',
  'pendientes-ia',
  'excepciones',
  'previsualizacion',
  'revision',
  'confirmacion',
] as const;

export type PolicyLane =
  | 'original'
  | 'master'
  | 'deterministic'
  | 'classification'
  | 'ai'
  | 'unknown'
  | 'not_applicable'
  | 'conflict';

export type StoredReviewStatus = 'pending' | 'automatic' | 'recorded';

const OPERATIONAL = new Set<IntelligenceAttribute>([
  'normalizedName', 'format', 'quantity', 'unit', 'family', 'subfamily', 'pack', 'abbreviation',
]);

const OPTIONAL_UNKNOWN = new Set<IntelligenceAttribute>([
  'brand', 'manufacturer', 'genericType', 'pack', 'abbreviation', 'format', 'quantity', 'unit',
]);

/** Decide si un atributo ya clasificado abre tarea. No acredita identidades ni usa la confianza del modelo. */
export function storedStatus(item: CatalogProposal): { status: StoredReviewStatus; lane: PolicyLane; reason: string } {
  if (item.discrepancy) {
    return { status: 'pending', lane: 'conflict', reason: 'El dato contradice un valor existente.' };
  }
  if (item.attribute === 'inconsistency') {
    return item.value
      ? { status: 'pending', lane: 'conflict', reason: 'La fila trae un conflicto que una persona debe revisar.' }
      : { status: 'recorded', lane: 'not_applicable', reason: 'Nota técnica sin conflicto aplicable.' };
  }
  if (item.method === 'model' || (item.method === 'simulated' && item.value)) {
    return { status: 'pending', lane: 'ai', reason: 'La simulación o el modelo no aprueban nada. La confianza declarada no se usa.' };
  }
  if (item.method === 'original') {
    return { status: 'recorded', lane: 'original', reason: 'Dato original conservado. No es una identidad verificada nueva.' };
  }
  if (item.method === 'identifier') {
    return { status: 'recorded', lane: 'original', reason: 'El identificador de entrada no se acredita ni se inventa.' };
  }
  if (item.method === 'master' && item.value) {
    return { status: 'automatic', lane: 'master', reason: 'Dato recuperado de una identidad ya contrastada. No acredita una identidad nueva.' };
  }
  if (item.attribute === 'brand' && (item.method === 'rule' || item.method === 'dictionary' || item.method === 'prior')) {
    return { status: 'pending', lane: 'classification', reason: 'Una marca extraída o de diccionario no queda acreditada sin revisión.' };
  }
  if (item.method === 'rule' && item.value && OPERATIONAL.has(item.attribute)) {
    const lane: PolicyLane = item.attribute === 'family' || item.attribute === 'subfamily' ? 'classification' : 'deterministic';
    return { status: 'automatic', lane, reason: 'Regla determinista sobre un atributo operativo. No modifica un dato oficial.' };
  }
  if (item.method === 'dictionary' && item.value && (item.attribute === 'family' || item.attribute === 'subfamily')) {
    return { status: 'automatic', lane: 'classification', reason: 'Clasificación de un diccionario autorizado, dentro de la taxonomía existente.' };
  }
  if (item.method === 'prior' && item.value && OPERATIONAL.has(item.attribute)) {
    const evidence = item.evidence ?? '';
    const knownRule = /aparece escrita|protector solar|higiene |producto sanitario|complemento|nutrición|limpieza facial|hidratación facial|Espacios unificados|DUPLO/i.test(evidence);
    if (knownRule && item.attribute !== 'brand') {
      return { status: 'automatic', lane: 'deterministic', reason: 'La caché recupera una regla ya reconocida. La procedencia sigue siendo la regla.' };
    }
    return { status: 'pending', lane: 'unknown', reason: 'La caché no conserva un método reconocible. No se inventa la procedencia.' };
  }
  if (!item.value && /no corresponde|no hay subfamilia existente/i.test(item.evidence ?? '')) {
    return { status: 'recorded', lane: 'not_applicable', reason: 'El atributo no corresponde a este producto.' };
  }
  if (!item.value && OPTIONAL_UNKNOWN.has(item.attribute)) {
    return { status: 'recorded', lane: 'unknown', reason: 'Atributo opcional sin información. No bloquea el resto de la fila.' };
  }
  if (!item.value && item.attribute === 'family') {
    return { status: 'pending', lane: 'unknown', reason: 'Falta una clasificación obligatoria y no hay regla segura.' };
  }
  if (item.value) {
    return { status: 'pending', lane: 'unknown', reason: 'El valor no entra en una política de resolución automática.' };
  }
  return { status: 'recorded', lane: 'unknown', reason: 'Sin propuesta válida y sin tarea de revisión.' };
}
