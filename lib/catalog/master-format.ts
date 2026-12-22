/** Fechas de presentación. No altera el valor guardado. */
export function formatSpanishDate(value: unknown, mode: 'date' | 'datetime' = 'date'): string {
  if (value == null || value === '') return 'No informada';
  const raw = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly && mode === 'date') {
    return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return 'No informada';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(mode === 'datetime'
      ? { hour: '2-digit' as const, minute: '2-digit' as const, hourCycle: 'h23' as const }
      : {}),
  }).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const day = `${read('day')}/${read('month')}/${read('year')}`;
  if (mode === 'date') return day;
  return `${day} ${read('hour')}:${read('minute')}`;
}

export function formatSpanishNumber(value: number): string {
  return new Intl.NumberFormat('es-ES', {
    useGrouping: true,
    maximumFractionDigits: 0,
  }).format(value);
}
