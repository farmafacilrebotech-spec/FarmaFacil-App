export type CimaFetch = typeof fetch;

export type CimaResponse =
  | { status: 204; body: null; raw: '' }
  | { status: 200; body: unknown; raw: string };

export type CimaClientOptions = {
  baseUrl?: string;
  fetch?: CimaFetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  maxAttempts?: number;
  minIntervalMs?: number;
  signal?: AbortSignal;
  now?: () => number;
};

const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

const DEFAULT_BASE = 'https://cima.aemps.es/cima/rest/';

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class CimaClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: CimaFetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly maxAttempts: number;
  private readonly minIntervalMs: number;
  private readonly signal: AbortSignal | undefined;
  private paceChain: Promise<void> = Promise.resolve();

  constructor(options: CimaClientOptions = {}) {
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE;
    this.fetchImpl = options.fetch ?? fetch;
    this.sleep = options.sleep ?? defaultSleep;
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.maxAttempts = options.maxAttempts ?? 4;
    this.minIntervalMs = options.minIntervalMs ?? 150;
    this.signal = options.signal;
  }

  async get(path: string): Promise<CimaResponse> {
    const url = new URL(path.replace(/^\//, ''), this.baseUrl).toString();
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      this.throwIfAborted();
      await this.pace();
      try {
        const response = await this.fetchOnce(url);
        if (response.status === 204) {
          return { status: 204, body: null, raw: '' };
        }
        const raw = await response.text();
        if (RETRY_STATUSES.has(response.status)) {
          lastError = new Error(`http_${response.status}`);
          await this.backoff(attempt, lastError);
          continue;
        }
        if (!response.ok) {
          throw new Error(`http_${response.status}`);
        }
        if (!raw) {
          throw new Error('empty_body');
        }
        let body: unknown;
        try {
          body = JSON.parse(raw) as unknown;
        } catch {
          throw new Error('invalid_json');
        }
        if (body === null || typeof body !== 'object') {
          throw new Error('invalid_json');
        }
        return { status: 200, body, raw };
      } catch (error) {
        const resolved = error instanceof Error ? error : new Error('cima_fetch_failed');
        if (this.signal?.aborted || resolved.message.startsWith('http_4')) {
          throw resolved;
        }
        if (resolved.message === 'invalid_json' || resolved.message === 'empty_body') {
          throw resolved;
        }
        lastError = resolved;
        await this.backoff(attempt, resolved);
      }
    }
    throw lastError ?? new Error('cima_fetch_failed');
  }

  private async fetchOnce(url: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onParent = () => controller.abort();
    this.signal?.addEventListener('abort', onParent);
    try {
      return await this.fetchImpl(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'FarmaFacil-CIMA-Import/0.2',
        },
      });
    } finally {
      clearTimeout(timer);
      this.signal?.removeEventListener('abort', onParent);
    }
  }

  private async backoff(attempt: number, error: Error): Promise<void> {
    this.throwIfAborted();
    if (attempt >= this.maxAttempts) {
      throw error;
    }
    const waitMs = 500 * 2 ** (attempt - 1);
    await this.sleep(waitMs);
  }

  private pace(): Promise<void> {
    if (this.minIntervalMs <= 0) return Promise.resolve();
    const slot = this.paceChain.then(() => this.sleep(this.minIntervalMs));
    this.paceChain = slot.then(
      () => undefined,
      () => undefined,
    );
    return slot;
  }

  private throwIfAborted(): void {
    if (this.signal?.aborted) {
      throw new Error('aborted');
    }
  }
}

export function createLimiter(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  const size = Math.max(1, limit);
  let active = 0;
  const queue: Array<() => void> = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active >= size) {
      await new Promise<void>((resolve) => {
        queue.push(resolve);
      });
    }
    active += 1;
    try {
      return await task();
    } finally {
      active -= 1;
      const next = queue.shift();
      if (next) next();
    }
  };
}

function queryString(query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value != null && value !== '') params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** Rutas de la API REST de CIMA. La paginación se añade con buildPagePath. */
export const cimaPaths = {
  medicines(query: Record<string, string | undefined> = {}): string {
    return `medicamentos${queryString(query)}`;
  },
  presentations(query: Record<string, string | undefined> = {}): string {
    return `presentaciones${queryString(query)}`;
  },
  medicine(nregistro: string): string {
    return `medicamento?nregistro=${encodeURIComponent(nregistro)}`;
  },
  presentation(cn: string): string {
    return `presentacion/${encodeURIComponent(cn)}`;
  },
  activeIngredients(nombre: string): string {
    return `maestras?maestra=1&nombre=${encodeURIComponent(nombre)}`;
  },
  atc(codigo?: string): string {
    return codigo ? `maestras?maestra=7&codigo=${encodeURIComponent(codigo)}` : 'maestras?maestra=7';
  },
  pharmaceuticalForms(): string {
    return 'maestras?maestra=3';
  },
  laboratories(nombre: string): string {
    return `maestras?maestra=6&nombre=${encodeURIComponent(nombre)}`;
  },
  supply(): string {
    return 'psuministro';
  },
  changes(fecha: string): string {
    return `registroCambios?fecha=${encodeURIComponent(fecha)}`;
  },
  notes(nregistro: string): string {
    return `notas?nregistro=${encodeURIComponent(nregistro)}`;
  },
};

export function parseList(body: unknown): {
  totalFilas: number;
  pagina: number;
  tamanioPagina: number;
  resultados: Array<Record<string, unknown>>;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new Error('invalid_list_response');
  }
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.resultados) || typeof record.totalFilas !== 'number') {
    throw new Error('invalid_list_response');
  }
  const resultados: Array<Record<string, unknown>> = [];
  for (const row of record.resultados) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error('invalid_list_row');
    }
    resultados.push(row as Record<string, unknown>);
  }
  return {
    totalFilas: record.totalFilas,
    pagina: typeof record.pagina === 'number' ? record.pagina : 1,
    tamanioPagina: typeof record.tamanioPagina === 'number' ? record.tamanioPagina : resultados.length,
    resultados,
  };
}
