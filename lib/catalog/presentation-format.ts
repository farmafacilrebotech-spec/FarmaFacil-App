export function normalizePresentationFormat(raw: string | null | undefined): string | null {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text
    .replace(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(ml|ML|Ml)\b/g, '$1 x $2 ml')
    .replace(/(\d+(?:[.,]\d+)?)\s*(ml|ML|Ml)\b/g, '$1 ml')
    .replace(/(\d+(?:[.,]\d+)?)\s*(gr|GR|Gr|g|G)\b/g, '$1 g')
    .replace(/(\d+)\s*(caps|CAPS|Caps|cps|CPS|Cps)\b/g, '$1 cápsulas')
    .replace(/(\d+)\s*(perlas|PERLAS)\b/g, '$1 perlas')
    .replace(/(\d+)\s*(uds|UDS|Uds|ud|UD)\b/g, '$1 uds')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatSpanishPrice(raw: string | number | null | undefined): string {
  if (raw == null || String(raw).trim() === '') return '—';
  const numeric = typeof raw === 'number' ? raw : Number(String(raw).replace(/\s/g, '').replace('€', '').replace(',', '.'));
  if (!Number.isFinite(numeric)) return String(raw);
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(numeric);
}

export function formatSourceLocator(locator: string | null | undefined): string {
  const raw = String(locator ?? '').trim();
  if (!raw) return 'Documento original';
  const sheet = raw.match(/^(.+?)!(\d+)$/);
  if (sheet) return `Hoja ${sheet[1]} · Fila ${sheet[2]}`;
  const page = raw.match(/^(?:p[aá]g(?:ina)?\.?\s*)(\d+)$/i);
  if (page) return `Página ${page[1]}`;
  return raw;
}

export function provenanceLabel(source: {
  source?: string | null;
  method?: string | null;
  validated?: boolean | null;
} | null | undefined): string {
  if (!source) return 'Sin procedencia';
  if (source.validated) return 'Dato validado por SuperAdmin';
  if (source.source === 'ai_proposal' || source.method === 'ai_text' || source.method === 'ai_vision') return 'Propuesta de IA';
  if (source.source === 'normalized' && source.method === 'spreadsheet') return 'Dato extraído automáticamente';
  if (source.method === 'deterministic' || source.source === 'normalized') return 'Propuesta convencional';
  if (source.source === 'literal') return 'Dato original del proveedor';
  return 'Dato extraído automáticamente';
}
