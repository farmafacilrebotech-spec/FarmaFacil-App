/**
 * Disponibilidad de consulta humana según el horario público real
 * (`pharmacy_settings.schedule` + timezone). No usa hours_info de QA.
 */

export type PharmacyHoursAvailability = {
  openNow: boolean | null;
  scheduleText: string | null;
  timezone: string;
  nextOpeningLabel: string | null;
  statusLabel: string;
  consultHint: string;
};

type DayWindow = { startMin: number; endMin: number };

const DAY_INDEX: Record<string, number> = {
  domingo: 0,
  dom: 0,
  d: 0,
  lunes: 1,
  lun: 1,
  l: 1,
  martes: 2,
  mar: 2,
  miercoles: 3,
  mie: 3,
  x: 3,
  jueves: 4,
  jue: 4,
  j: 4,
  viernes: 5,
  vie: 5,
  v: 5,
  sabado: 6,
  sab: 6,
  s: 6,
};

const DAY_LABEL = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseClock(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? '0');
  if (!Number.isInteger(h) || !Number.isInteger(min)) return null;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

function expandDays(token: string): number[] {
  const t = fold(token).replace(/\./g, '');
  if (!t) return [];
  if (t === 'l-v' || t === 'lunes a viernes' || t === 'lunes-viernes') {
    return [1, 2, 3, 4, 5];
  }
  if (t.includes(' a ')) {
    const [a, b] = t.split(' a ');
    const start = DAY_INDEX[a ?? ''];
    const end = DAY_INDEX[b ?? ''];
    if (start == null || end == null) return [];
    const out: number[] = [];
    let d = start;
    for (let i = 0; i < 7; i += 1) {
      out.push(d);
      if (d === end) break;
      d = (d + 1) % 7;
    }
    return out;
  }
  const single = DAY_INDEX[t];
  return single == null ? [] : [single];
}

function parseWindows(text: string): DayWindow[] {
  const windows: DayWindow[] = [];
  const re = /(\d{1,2}(?::\d{2})?)\s*-\s*(\d{1,2}(?::\d{2})?)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const startMin = parseClock(match[1] ?? '');
    const endMin = parseClock(match[2] ?? '');
    if (startMin == null || endMin == null || endMin <= startMin) continue;
    windows.push({ startMin, endMin });
  }
  return windows;
}

export function parsePharmacySchedule(
  schedule: string | null | undefined
): Map<number, DayWindow[]> | null {
  const raw = (schedule ?? '').trim();
  if (!raw) return null;
  const folded = fold(raw);
  const byDay = new Map<number, DayWindow[]>();
  for (let d = 0; d < 7; d += 1) byDay.set(d, []);

  const chunks = folded
    .split(/;|\.(?=\s|$)| y (?=[lds]|sabado|domingo|lunes)/)
    .map((c) => c.trim())
    .filter(Boolean);

  let parsedAny = false;
  for (const chunk of chunks) {
    const closed = /\bcerrad[oa]s?\b/.test(chunk);
    const dayPart = chunk
      .replace(/\bcerrad[oa]s?\b/g, '')
      .replace(/\d{1,2}(?::\d{2})?\s*-\s*\d{1,2}(?::\d{2})?/g, '')
      .replace(/\by\b/g, ' ')
      .trim();
    const days = expandDays(dayPart);
    if (!days.length) continue;
    parsedAny = true;
    if (closed) {
      for (const d of days) byDay.set(d, []);
      continue;
    }
    const windows = parseWindows(chunk);
    if (!windows.length) continue;
    for (const d of days) {
      byDay.set(d, [...(byDay.get(d) ?? []), ...windows]);
    }
  }

  return parsedAny ? byDay : null;
}

function zonedParts(now: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(now).map((p) => [p.type, p.value])
  );
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    weekday: weekdayMap[parts.weekday ?? ''] ?? now.getUTCDay(),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function nextOpening(
  byDay: Map<number, DayWindow[]>,
  weekday: number,
  minutes: number
): { dayOffset: number; startMin: number } | null {
  for (let offset = 0; offset < 8; offset += 1) {
    const day = (weekday + offset) % 7;
    const windows = [...(byDay.get(day) ?? [])].sort(
      (a, b) => a.startMin - b.startMin
    );
    for (const w of windows) {
      if (offset === 0 && w.startMin <= minutes) continue;
      return { dayOffset: offset, startMin: w.startMin };
    }
  }
  return null;
}

export function describePharmacyHours(input: {
  schedule?: string | null;
  timezone?: string | null;
  now?: Date;
}): PharmacyHoursAvailability {
  const timezone = (input.timezone ?? '').trim() || 'Europe/Madrid';
  const scheduleText = (input.schedule ?? '').trim() || null;
  const parsed = parsePharmacySchedule(scheduleText);
  const now = input.now ?? new Date();

  if (!parsed) {
    return {
      openNow: null,
      scheduleText,
      timezone,
      nextOpeningLabel: null,
      statusLabel: scheduleText
        ? `Horario publicado: ${scheduleText}`
        : 'Horario no publicado',
      consultHint:
        'Puedes dejar tu consulta. El equipo farmacéutico responderá cuando pueda atenderte.',
    };
  }

  const { weekday, minutes } = zonedParts(now, timezone);
  const today = parsed.get(weekday) ?? [];
  const openNow = today.some(
    (w) => minutes >= w.startMin && minutes < w.endMin
  );
  const next = openNow ? null : nextOpening(parsed, weekday, minutes);
  const nextOpeningLabel = next
    ? next.dayOffset === 0
      ? `hoy a las ${formatMinutes(next.startMin)}`
      : next.dayOffset === 1
        ? `mañana a las ${formatMinutes(next.startMin)}`
        : `el ${DAY_LABEL[(weekday + next.dayOffset) % 7]} a las ${formatMinutes(next.startMin)}`
    : null;

  if (openNow) {
    return {
      openNow: true,
      scheduleText,
      timezone,
      nextOpeningLabel: null,
      statusLabel: 'Farmacia abierta ahora',
      consultHint:
        'Puedes enviar tu consulta ahora. El equipo farmacéutico responderá en cuanto pueda atenderte. No es atención urgente.',
    };
  }

  return {
    openNow: false,
    scheduleText,
    timezone,
    nextOpeningLabel,
    statusLabel: nextOpeningLabel
      ? `Farmacia cerrada ahora. Próxima apertura: ${nextOpeningLabel}`
      : 'Farmacia cerrada ahora',
    consultHint:
      'Puedes dejar tu consulta fuera de horario. La respuesta será posterior, cuando la farmacia vuelva a atender. No es atención urgente.',
  };
}
