import { parseList } from './client.ts';

export type CimaChange = {
  nregistro: string;
  nombre: string | null;
  tipoCambio: number;
  cambios: string[];
  fechaMs: number | null;
};

const DETAIL_CHANGES = new Set(['estado', 'comerc', 'prosp', 'ft', 'notasSeguridad', 'fotos', 'otros']);

export function parseChangeFeed(body: unknown): ReturnType<typeof parseList> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('invalid_list_response');
  }
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.resultados) && (Array.isArray(record.cambio) || Array.isArray(record.cambios))) {
    return parseList({ ...record, resultados: record.cambio ?? record.cambios });
  }
  return parseList(body);
}

export function readChange(row: Record<string, unknown>): CimaChange | null {
  if (typeof row.nregistro !== 'string' || !row.nregistro.trim()) return null;
  const tipo = typeof row.tipoCambio === 'number' ? row.tipoCambio : Number(row.tipoCambio);
  if (!Number.isInteger(tipo)) return null;
  const rawChanges = Array.isArray(row.cambio) ? row.cambio : [];
  const cambios = rawChanges.filter((item): item is string => typeof item === 'string' && item.length > 0);
  const fechaMs = typeof row.fecha === 'number' && Number.isFinite(row.fecha) ? row.fecha : null;
  return {
    nregistro: row.nregistro.trim(),
    nombre: typeof row.nombre === 'string' ? row.nombre : null,
    tipoCambio: tipo,
    cambios,
    fechaMs,
  };
}

export function needsMonograph(change: CimaChange): boolean {
  if (change.tipoCambio === 1 || change.tipoCambio === 2) return true;
  const substantive = change.cambios.filter((item) => item !== 'matinf');
  if (substantive.length === 0 && change.cambios.includes('matinf')) return false;
  if (substantive.some((item) => DETAIL_CHANGES.has(item))) return true;
  return change.cambios.length === 0;
}

export function cimaDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) throw new Error('invalid_sync_date');
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function isoDate(cima: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cima);
  if (!match) throw new Error('invalid_cima_date');
  return `${match[3]}-${match[2]}-${match[1]}`;
}
