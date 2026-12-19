/**
 * Presentación de Gestionar piloto según la fase.
 * No cambia datos: solo interpreta el estado ya guardado.
 */

export type PilotPhase = 'unprepared' | 'prepared' | 'active' | 'finished';

export type PilotSubscriptionKind = 'none' | 'trial' | 'paid' | 'other';

const PREPARED = new Set(['draft', 'ready']);
const ACTIVE = new Set(['active', 'extended']);
const FINISHED = new Set(['ended', 'converted', 'cancelled']);

export function pilotPhase(trialStatus: string | null | undefined): PilotPhase {
  const status = (trialStatus ?? '').trim().toLowerCase();
  if (!status) return 'unprepared';
  if (PREPARED.has(status)) return 'prepared';
  if (ACTIVE.has(status)) return 'active';
  if (FINISHED.has(status)) return 'finished';
  return 'unprepared';
}

export function classifyPilotSubscription(
  status: string | null | undefined
): PilotSubscriptionKind {
  const value = (status ?? '').trim().toLowerCase();
  if (!value) return 'none';
  if (value === 'trialing') return 'trial';
  if (value === 'active' || value === 'past_due' || value === 'paused') {
    return 'paid';
  }
  return 'other';
}

export function pilotSubscriptionLabel(kind: PilotSubscriptionKind): string {
  switch (kind) {
    case 'trial':
      return 'Suscripción de prueba';
    case 'paid':
      return 'Suscripción comercial de pago';
    case 'other':
      return 'Suscripción no vigente';
    default:
      return 'Sin suscripción';
  }
}

export function pilotFinishedResult(trialStatus: string | null | undefined): string {
  switch ((trialStatus ?? '').trim().toLowerCase()) {
    case 'converted':
      return 'El piloto terminó con contratación.';
    case 'cancelled':
      return 'El piloto se canceló.';
    case 'ended':
      return 'El piloto se cerró sin contratación.';
    default:
      return 'El piloto ya no está en curso.';
  }
}

export function formatPilotDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Madrid',
  }).format(date);
}

export function entitlementStatusLabel(
  status: string | null | undefined
): string {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'trial':
      return 'En prueba';
    case 'active':
      return 'Activo';
    case 'suspended':
      return 'Suspendido';
    case 'cancelled':
      return 'Cancelado';
    default:
      return 'No habilitado';
  }
}

export type PilotServiceLine = {
  key: string;
  label: string;
  statusLabel: string;
};

export function pilotServiceLines(input: {
  subscriptionKind: PilotSubscriptionKind;
  entitlements: Array<{ key: string; status: string | null }>;
  scope: 'app' | 'app_kiosk' | null;
}): PilotServiceLine[] {
  const byKey = new Map(
    input.entitlements.map((row) => [row.key, row.status] as const)
  );
  const lines: PilotServiceLine[] = [
    {
      key: 'subscription',
      label: 'Suscripción',
      statusLabel: pilotSubscriptionLabel(input.subscriptionKind),
    },
    {
      key: 'orders',
      label: 'Pedidos',
      statusLabel: entitlementStatusLabel(byKey.get('orders') ?? null),
    },
    {
      key: 'assistant_ai',
      label: 'Asistente',
      statusLabel: entitlementStatusLabel(byKey.get('assistant_ai') ?? null),
    },
  ];
  if (input.scope === 'app_kiosk') {
    lines.push({
      key: 'kiosk',
      label: 'Kiosko',
      statusLabel: entitlementStatusLabel(byKey.get('kiosk') ?? null),
    });
  }
  return lines;
}

export function kioskServiceEnabled(uiState: string | null | undefined): boolean {
  return uiState === 'trial_active' || uiState === 'active';
}
