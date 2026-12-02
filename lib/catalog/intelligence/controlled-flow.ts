import { readFileSync } from 'node:fs';

import { sharedMasterAllowed } from '../universal-import.ts';
import { attributeLabel } from './presentation.ts';
import { storedStatus, type PolicyLane, type StoredReviewStatus } from './automation-policy.ts';
import { classifyReference, estimateCatalogCostCents, sourceBlocked } from './engine.ts';
import { proposal, type CatalogProposal, type IntelligenceContext, type IntelligenceInput } from './schema.ts';

export type ControlledSource = {
  pharmacyId: string;
  sourceName: string;
  name: string;
  cn: string | null;
  ean: string | null;
  brand: string | null;
  manufacturer: string | null;
  officialName: string | null;
  officialLaboratory: string | null;
  priceCents: number | null;
  stock: number | null;
  medicine: boolean;
  identifierConflict: boolean;
  simulateAi: boolean;
};

export type ControlledDecision = {
  attribute: string;
  status: StoredReviewStatus;
  lane: PolicyLane;
  reason: string;
  value: string | null;
};

export type ControlledProduct = {
  pharmacyId: string;
  sourceName: string;
  name: string;
  fingerprint: string;
  duplicate: boolean;
  recognized: boolean;
  blocked: boolean;
  priceCents: number | null;
  stock: number | null;
  decisions: ControlledDecision[];
  reasons: string[];
};

export type ControlledPreview = {
  rows: number;
  products: number;
  duplicates: number;
  recognized: number;
  resolvedByRules: number;
  newCandidates: number;
  aiProducts: number;
  reviewProducts: number;
  conflictProducts: number;
  blockedProducts: number;
  attributes: number;
  reviewAttributes: number;
  automaticAttributes: number;
  recordedAttributes: number;
  estimatedCents: number;
  measuredCents: number;
  incorporation: 'bloqueada';
  externalCalls: 0;
  pharmacies: { id: string; products: number; prices: number[] }[];
  items: ControlledProduct[];
};

const COLUMNS = [
  'farmacia', 'nombre', 'cn', 'ean', 'marca', 'fabricante', 'nombre_oficial', 'laboratorio_oficial',
  'precio', 'stock', 'medicamento', 'conflicto_identificador', 'simular_ia',
] as const;

export function parseControlledCsv(text: string): ControlledSource[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim().length > 0);
  const header = lines[0]?.split(',').map((cell) => cell.trim()) ?? [];
  if (header.join(',') !== COLUMNS.join(',')) {
    throw new Error('controlled_csv_columns');
  }
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const value = (name: (typeof COLUMNS)[number]) => (cells[COLUMNS.indexOf(name)] ?? '').trim();
    const pharmacy = value('farmacia');
    return {
      pharmacyId: pharmacy,
      sourceName: pharmacy,
      name: value('nombre'),
      cn: cleanIdentifier(value('cn'), 'cn'),
      ean: cleanIdentifier(value('ean'), 'ean'),
      brand: empty(value('marca')),
      manufacturer: empty(value('fabricante')),
      officialName: empty(value('nombre_oficial')),
      officialLaboratory: empty(value('laboratorio_oficial')),
      priceCents: priceCents(value('precio')),
      stock: value('stock') ? Number(value('stock')) : null,
      medicine: value('medicamento') === 'si',
      identifierConflict: value('conflicto_identificador') === 'si',
      simulateAi: value('simular_ia') === 'si',
    };
  });
}

function empty(value: string): string | null {
  return value.length > 0 ? value : null;
}

function cleanIdentifier(value: string, kind: 'cn' | 'ean'): string | null {
  if (!value) return null;
  if (kind === 'cn' && /^\d{6,7}$/.test(value)) return value;
  if (kind === 'ean' && /^\d{13}$/.test(value)) return value;
  return null;
}

function priceCents(value: string): number | null {
  if (!value) return null;
  const parsed = Number(value.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 100);
}

export function loadControlledFixture(path: string): string {
  return readFileSync(path, 'utf8');
}

export function previewControlledFile(csv: string, context: IntelligenceContext, seen: ReadonlySet<string> = new Set()): ControlledPreview {
  if (sourceBlocked('Hefame – CRFARMA') !== true) throw new Error('hefame_guard_missing');
  const sources = parseControlledCsv(csv);
  const items: ControlledProduct[] = [];
  const localSeen = new Set(seen);
  for (const [index, source] of sources.entries()) {
    const input: IntelligenceInput = {
      rowIndex: index,
      name: source.name,
      cn: source.cn,
      ean: source.ean,
      brand: source.brand,
      manufacturer: source.manufacturer,
      officialName: source.officialName,
      officialLaboratory: source.officialLaboratory,
      sourceName: source.sourceName,
      scope: 'restricted',
    };
    const classified = classifyReference(input, context);
    const duplicate = localSeen.has(`${source.pharmacyId}|${classified.fingerprint}`);
    localSeen.add(`${source.pharmacyId}|${classified.fingerprint}`);
    const proposals = source.simulateAi ? [...classified.proposals, simulatedProposal(context.observedAt)] : classified.proposals;
    const decisions = source.medicine
      ? proposals.map((item) => ({
        attribute: item.attribute,
        status: 'recorded' as const,
        lane: 'not_applicable' as const,
        reason: 'Medicamento bloqueado. No se clasifica para incorporarlo.',
        value: item.value,
      }))
      : proposals.map((item) => {
        const decision = storedStatus(item);
        return { attribute: item.attribute, status: decision.status, lane: decision.lane, reason: decision.reason, value: item.value };
      });
    if (source.identifierConflict && !decisions.some((item) => item.lane === 'conflict')) {
      decisions.push({
        attribute: 'inconsistency',
        status: 'pending',
        lane: 'conflict',
        reason: 'El identificador contradice el maestro. No se acredita.',
        value: source.cn,
      });
    }
    const recognized = source.officialName != null && source.officialName.trim().toUpperCase() === source.name.trim().toUpperCase() && !source.identifierConflict;
    const blocked = source.medicine || sourceBlocked(source.sourceName);
    const reasons = decisions.filter((item) => item.status === 'pending').map((item) => `${attributeLabel(item.attribute)}. ${item.reason}`);
    if (blocked) reasons.unshift('Producto bloqueado. No entra en el maestro ni se publica.');
    items.push({
      pharmacyId: source.pharmacyId,
      sourceName: source.sourceName,
      name: source.name,
      fingerprint: classified.fingerprint,
      duplicate,
      recognized,
      blocked,
      priceCents: source.priceCents,
      stock: source.stock,
      decisions: duplicate ? [] : decisions,
      reasons: duplicate ? ['Fila duplicada. No abre otra tarea.'] : reasons,
    });
  }
  return summarize(items);
}

function simulatedProposal(observedAt: string): CatalogProposal {
  return {
    ...proposal({
      attribute: 'family',
      value: 'Propuesta simulada',
      evidence: 'Simulación identificada de B.1.4.4. No hubo llamada externa.',
      method: 'model',
      source: 'simulacion',
      observedAt,
      model: 'simulacion-b144',
    }),
    confidence: 0.99,
  };
}

function summarize(items: ControlledProduct[]): ControlledPreview {
  const active = items.filter((item) => !item.duplicate);
  const review = (item: ControlledProduct) => item.decisions.some((decision) => decision.status === 'pending');
  const conflict = (item: ControlledProduct) => item.decisions.some((decision) => decision.lane === 'conflict');
  const ai = (item: ControlledProduct) => item.decisions.some((decision) => decision.lane === 'ai');
  const rules = (item: ControlledProduct) => item.decisions.some((decision) => decision.status === 'automatic' && (decision.lane === 'classification' || decision.lane === 'deterministic'));
  const decisions = active.flatMap((item) => item.decisions);
  const pharmacies = [...new Set(items.map((item) => item.pharmacyId))].map((id) => ({
    id,
    products: active.filter((item) => item.pharmacyId === id).length,
    prices: active.filter((item) => item.pharmacyId === id).map((item) => item.priceCents ?? 0),
  }));
  return {
    rows: items.length,
    products: active.length,
    duplicates: items.filter((item) => item.duplicate).length,
    recognized: active.filter((item) => item.recognized).length,
    resolvedByRules: active.filter((item) => rules(item) && !item.blocked && !review(item)).length,
    newCandidates: active.filter((item) => !item.recognized && !item.blocked).length,
    aiProducts: active.filter(ai).length,
    reviewProducts: active.filter((item) => review(item) || item.blocked).length,
    conflictProducts: active.filter(conflict).length,
    blockedProducts: active.filter((item) => item.blocked).length,
    attributes: decisions.length,
    reviewAttributes: decisions.filter((item) => item.status === 'pending').length,
    automaticAttributes: decisions.filter((item) => item.status === 'automatic').length,
    recordedAttributes: decisions.filter((item) => item.status === 'recorded').length,
    estimatedCents: estimateCatalogCostCents(active.length),
    measuredCents: 0,
    incorporation: 'bloqueada',
    externalCalls: 0,
    pharmacies,
    items,
  };
}

export function assertRightsStayClosed(): boolean {
  return sharedMasterAllowed('unreviewed') === false && sharedMasterAllowed('commercial_cleared') === true;
}

export type RunnerStatus = 'queued' | 'running' | 'paused' | 'cancelled' | 'completed' | 'error';

export type RunnerState = {
  status: RunnerStatus;
  checkpoint: number;
  attempts: number;
  partial: number;
  spentCents: number;
  tasks: string[];
  error: string | null;
};

export function createRunner(total: number): RunnerState {
  return { status: 'queued', checkpoint: 0, attempts: 0, partial: 0, spentCents: 0, tasks: [], error: null };
}

export function stepRunner(input: {
  state: RunnerState;
  keys: readonly string[];
  batchSize: number;
  budgetCents: number;
  otherRunning: boolean;
  failAt: number | null;
}): RunnerState {
  const state = { ...input.state, tasks: [...input.state.tasks] };
  if (state.status === 'paused' || state.status === 'cancelled' || state.status === 'completed') return state;
  if (input.otherRunning) {
    return { ...state, status: 'error', attempts: state.attempts + 1, error: 'intelligence_concurrency_limit' };
  }
  if (input.budgetCents <= 0) {
    return { ...state, status: 'error', error: 'intelligence_budget_required' };
  }
  const slice = input.keys.slice(state.checkpoint, state.checkpoint + input.batchSize);
  state.status = 'running';
  for (const [offset, key] of slice.entries()) {
    const index = state.checkpoint + offset;
    if (input.failAt === index) {
      return { ...state, status: 'error', attempts: state.attempts + 1, error: 'fallo_simulado', partial: state.checkpoint };
    }
    if (!state.tasks.includes(key)) state.tasks.push(key);
  }
  const processed = state.checkpoint + slice.length;
  const estimated = estimateCatalogCostCents(processed);
  if (estimated > input.budgetCents) {
    return { ...state, status: 'error', error: 'presupuesto_superado', partial: state.checkpoint, spentCents: state.spentCents };
  }
  return {
    ...state,
    status: processed >= input.keys.length ? 'completed' : 'queued',
    checkpoint: processed,
    partial: processed,
    spentCents: 0,
    error: null,
  };
}

export function pauseRunner(state: RunnerState): RunnerState {
  if (state.status !== 'queued' && state.status !== 'running') return state;
  return { ...state, status: 'paused' };
}

export function resumeRunner(state: RunnerState): RunnerState {
  if (state.status !== 'paused' && state.status !== 'error') return state;
  return { ...state, status: 'queued', error: null };
}

export function cancelRunner(state: RunnerState): RunnerState {
  if (state.status === 'completed') return state;
  return { ...state, status: 'cancelled' };
}
