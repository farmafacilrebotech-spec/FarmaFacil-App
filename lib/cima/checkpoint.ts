export type ImportPhaseKind = 'medicine' | 'presentation' | 'supply';

export type PhasePlan = {
  id: string;
  path: string;
  kind: ImportPhaseKind;
  nextPage: number;
  done: boolean;
  expected: number | null;
  fetched: number;
  pageLimit?: number;
};

export type ImportCheckpoint = {
  version: 1;
  phases: PhasePlan[];
  notesCursor: string | null;
  notesDone: boolean;
  detailCursor: string | null;
  detailDone: boolean;
};

export type PageAssessment = {
  done: boolean;
  error: string | null;
};

export function initialCheckpoint(): ImportCheckpoint {
  return {
    version: 1,
    phases: [
      {
        id: 'medicines-authorized',
        path: 'medicamentos?autorizados=1',
        kind: 'medicine',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
      {
        id: 'medicines-not-authorized',
        path: 'medicamentos?autorizados=0',
        kind: 'medicine',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
      {
        id: 'presentations-commercialized',
        path: 'presentaciones?comerc=1',
        kind: 'presentation',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
      {
        id: 'presentations-not-commercialized',
        path: 'presentaciones?comerc=0',
        kind: 'presentation',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
      {
        id: 'supply',
        path: 'psuministro',
        kind: 'supply',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
    ],
    notesCursor: null,
    notesDone: false,
    detailCursor: null,
    detailDone: false,
  };
}

export function buildPagePath(path: string, page: number): string {
  const join = path.includes('?') ? '&' : '?';
  return `${path}${join}pagina=${page}`;
}

export function nextPhase(checkpoint: ImportCheckpoint): PhasePlan | null {
  return checkpoint.phases.find((phase) => !phase.done) ?? null;
}

/**
 * CIMA fija el tamaño de página. Una página corta antes del total
 * significa que se han perdido filas y la carga debe detenerse.
 */
export function assessPage(input: {
  page: number;
  pageSize: number;
  rowCount: number;
  totalFilas: number;
}): PageAssessment {
  const { page, pageSize, rowCount, totalFilas } = input;
  if (page < 1 || pageSize < 1 || totalFilas < 0 || rowCount < 0) {
    return { done: false, error: 'invalid_page_shape' };
  }
  const seenBefore = (page - 1) * pageSize;
  if (seenBefore > totalFilas) return { done: false, error: 'page_beyond_total' };
  const seen = seenBefore + rowCount;
  if (rowCount > pageSize) return { done: false, error: 'page_over_size' };
  if (seen < totalFilas && rowCount < pageSize) return { done: false, error: 'short_page' };
  if (seen > totalFilas) return { done: false, error: 'page_exceeds_total' };
  return { done: seen >= totalFilas, error: null };
}

export function capPhase(checkpoint: ImportCheckpoint, phaseId: string): ImportCheckpoint {
  return {
    ...checkpoint,
    phases: checkpoint.phases.map((phase) => {
      if (phase.id !== phaseId || phase.pageLimit == null) return phase;
      if (phase.nextPage > phase.pageLimit) return { ...phase, done: true };
      return phase;
    }),
  };
}

export function markEmpty(checkpoint: ImportCheckpoint, phaseId: string): ImportCheckpoint {
  return {
    ...checkpoint,
    phases: checkpoint.phases.map((phase) => {
      if (phase.id !== phaseId) return phase;
      if (phase.expected != null && phase.expected > 0) {
        throw new Error('empty_page_after_total');
      }
      return { ...phase, expected: 0, done: true };
    }),
  };
}

export function restartPhase(checkpoint: ImportCheckpoint, phaseId: string): ImportCheckpoint {
  return {
    ...checkpoint,
    phases: checkpoint.phases.map((phase) =>
      phase.id === phaseId ? { ...phase, nextPage: 1, done: false, expected: null, fetched: 0 } : phase,
    ),
  };
}

export function markPage(
  checkpoint: ImportCheckpoint,
  phaseId: string,
  input: { page: number; pageSize: number; rowCount: number; totalFilas: number },
): ImportCheckpoint {
  const assessment = assessPage(input);
  if (assessment.error) {
    throw new Error(assessment.error);
  }
  return {
    ...checkpoint,
    phases: checkpoint.phases.map((phase) => {
      if (phase.id !== phaseId) return phase;
      const expected = phase.expected ?? input.totalFilas;
      if (expected !== input.totalFilas) {
        throw new Error('total_changed_mid_phase');
      }
      return {
        ...phase,
        expected,
        fetched: phase.fetched + input.rowCount,
        nextPage: input.page + 1,
        done: assessment.done,
      };
    }),
  };
}
