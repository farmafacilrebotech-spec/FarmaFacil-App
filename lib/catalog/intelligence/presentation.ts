const FAMILIES_WITH_SUBFAMILIES = new Set(['Dermocosmética', 'Protección solar', 'Bebé e infantil']);

export const ATTRIBUTE_LABELS: Record<string, string> = {
  normalizedName: 'Nombre',
  brand: 'Marca',
  manufacturer: 'Fabricante',
  format: 'Formato',
  quantity: 'Cantidad',
  unit: 'Unidad',
  family: 'Familia',
  subfamily: 'Subfamilia',
  genericType: 'Tipo genérico',
  pack: 'Pack',
  abbreviation: 'Abreviatura',
  inconsistency: 'Conflicto',
};

export function attributeLabel(attribute: string): string {
  return ATTRIBUTE_LABELS[attribute] ?? 'Atributo';
}

export function methodLabel(method: string, evidence: string | null = null): string {
  if (method === 'rule' && evidence?.includes('aparece escrita')) return 'Extracción textual';
  if (method === 'dictionary') return 'Diccionario autorizado';
  if (method === 'model') return 'Propuesta de IA';
  if (method === 'master') return 'Dato del maestro';
  if (method === 'original') return 'Dato de origen';
  if (method === 'identifier') return 'Identificador';
  if (method === 'rule') return 'Regla';
  if (method === 'prior') return 'Caché';
  if (method === 'simulated') return 'Simulación';
  if (method === 'abstain') return 'Abstención';
  return 'No informado';
}

export function statusLabel(status: string): string {
  if (status === 'pending' || status === 'queued') return 'Pendiente';
  if (status === 'accepted' || status === 'approved') return 'Aceptada';
  if (status === 'rejected') return 'Rechazada';
  if (status === 'running') return 'En curso';
  if (status === 'completed') return 'Completada';
  if (status === 'cancelled') return 'Cancelada';
  if (status === 'error') return 'Con error';
  return 'No informado';
}

export function scopeLabel(scope: string): string {
  if (scope === 'global') return 'Global de pruebas';
  if (scope === 'restricted') return 'Restringido a la fuente';
  return 'No informado';
}

export function originLabel(sourceName: string | null): string {
  const text = (sourceName ?? '').toLowerCase();
  if (text.includes('sint')) return 'Sintético';
  if (text.includes('evalu')) return 'Evaluación autorizada';
  if (text.includes('hefame')) return 'Comercial no autorizado';
  if (!text) return 'Sin fuente';
  return 'Comercial';
}

export function formatEuroAmount(value: number): string {
  if (!Number.isFinite(value)) return 'No informado';
  const absolute = Math.abs(value);
  const digits = absolute === 0 ? 2 : absolute < 0.01 ? 6 : absolute < 1 ? 4 : 2;
  const formatted = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${formatted} €`;
}

export function formatSpanishCount(value: number): string {
  return new Intl.NumberFormat('es-ES', { useGrouping: true, maximumFractionDigits: 0 }).format(value);
}

export type AttributeApplicability = 'propuesto' | 'desconocido' | 'no_aplicable';

export function attributeApplicability(input: {
  attribute: string;
  value: string | null;
  family: string | null;
}): AttributeApplicability {
  if (input.value) return 'propuesto';
  if (input.attribute === 'inconsistency') return 'no_aplicable';
  if (input.attribute === 'pack' || input.attribute === 'abbreviation' || input.attribute === 'genericType') {
    return 'no_aplicable';
  }
  if (input.attribute === 'subfamily' && !FAMILIES_WITH_SUBFAMILIES.has(input.family ?? '')) {
    return 'no_aplicable';
  }
  return 'desconocido';
}

export function reviewAllowed(input: {
  value: string | null;
  applicability: AttributeApplicability;
  method: string;
  protected: boolean;
  discrepancy: string | null;
}): boolean {
  if (!input.value || input.applicability !== 'propuesto') return false;
  if (input.method === 'model' && input.protected && input.discrepancy) return false;
  return true;
}

export function samePendingProposal(input: {
  fingerprint: string;
  attribute: string;
  scope: string;
  sourceName: string | null;
  value: string | null;
  status: string;
}, candidate: {
  fingerprint: string;
  attribute: string;
  scope: string;
  sourceName: string | null;
  value: string | null;
  status: string;
}): boolean {
  return input.status === 'pending'
    && candidate.status === 'pending'
    && input.fingerprint === candidate.fingerprint
    && input.attribute === candidate.attribute
    && input.scope === candidate.scope
    && (input.sourceName ?? '') === (candidate.sourceName ?? '')
    && input.value === candidate.value;
}
