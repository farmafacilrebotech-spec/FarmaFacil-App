/**
 * Presentación humana del checklist de preparación de piloto.
 * Sin jerga técnica en la UI; CTAs a pantallas de solución.
 */

import { commercialPlanLabel } from './commercial-plan-labels.ts';
import type { PilotTrialPlanSku } from './pilots-queries.ts';

export type ReadinessSeverity = 'blocking' | 'recommendation' | 'na' | 'ok';

export type RawReadinessCheck = {
  key: string;
  ok: boolean;
  detail?: string;
  required?: string;
  severity?: string;
  count?: number;
  required_count?: number;
};

export type PresentedReadinessCheck = {
  key: string;
  title: string;
  explanation: string;
  whyNeeded: string;
  severity: ReadinessSeverity;
  /** true si falta y bloquea activación */
  pending: boolean;
  fixHref: string | null;
  fixLabel: string | null;
};

export type ReadinessPresentation = {
  ready: boolean;
  completed: number;
  totalApplicable: number;
  pendingBlocking: number;
  pendingRecommendations: number;
  progressPercent: number;
  planLabel: string | null;
  catalogModeLabel: string | null;
  activationMessage: string;
  /** Pendientes primero, luego superados / N/A */
  checks: PresentedReadinessCheck[];
};

const PHARMACY_STATUS_ES: Record<string, string> = {
  pending_setup: 'Pendiente de configuración',
  active: 'Activa',
  suspended: 'Suspendida',
  archived: 'Archivada',
  draft: 'Borrador',
};

const TRIAL_STATUS_ES: Record<string, string> = {
  draft: 'Borrador',
  ready: 'Preparado',
  active: 'Activo',
  extended: 'Ampliado',
  ended: 'Finalizado',
  converted: 'Convertido en cliente',
  cancelled: 'Cancelado',
  missing: 'No preparado',
};

export function pharmacyStatusLabelEs(status: string | null | undefined): string {
  const key = (status ?? '').trim().toLowerCase();
  return PHARMACY_STATUS_ES[key] ?? (status?.trim() || '—');
}

export function trialStatusLabelEs(status: string | null | undefined): string {
  const key = (status ?? '').trim().toLowerCase();
  return TRIAL_STATUS_ES[key] ?? (status?.trim() || '—');
}

export function catalogModeLabelEs(mode: string | null | undefined): string {
  const m = (mode ?? '').trim().toLowerCase();
  if (m === 'own') return 'Catálogo propio';
  if (m === 'generic') return 'Catálogo genérico FarmaFácil';
  return mode?.trim() || '—';
}

function severityOf(
  raw: RawReadinessCheck,
  fallback: ReadinessSeverity
): ReadinessSeverity {
  const s = (raw.severity ?? '').trim().toLowerCase();
  if (s === 'blocking' || s === 'recommendation' || s === 'na') return s;
  if (raw.ok) return 'ok';
  return fallback;
}

type CheckCopy = {
  title: string;
  whyNeeded: string;
  fixHref: (pharmacyId: string) => string | null;
  fixLabel: string | null;
  explanation: (raw: RawReadinessCheck, ctx: PresentCtx) => string;
};

type PresentCtx = {
  pharmacyId: string;
  trialPlanSku: PilotTrialPlanSku | null;
  catalogMode: string | null;
};

const CHECK_COPY: Record<string, CheckCopy> = {
  pharmacy: {
    title: 'Farmacia encontrada',
    whyNeeded: 'Sin farmacia no se puede preparar ni activar el piloto.',
    fixHref: () => '/farmacias',
    fixLabel: 'Ir a farmacias',
    explanation: () => 'No se ha encontrado la farmacia indicada.',
  },
  pharmacy_status: {
    title: 'Estado de la farmacia',
    whyNeeded:
      'El piloto solo se activa cuando la farmacia está pendiente de configuración comercial.',
    fixHref: (id) => `/farmacias/${id}`,
    fixLabel: 'Abrir ficha de la farmacia',
    explanation: (raw) => {
      const st = pharmacyStatusLabelEs(raw.detail);
      return raw.ok
        ? `Estado correcto: ${st}.`
        : `Estado actual: ${st}. Debe estar en «Pendiente de configuración».`;
    },
  },
  trial_ready: {
    title: 'Piloto preparado',
    whyNeeded: 'Antes de activar, el piloto debe estar en estado Preparado.',
    fixHref: () => '/tarifas?tab=pilotos',
    fixLabel: 'Ir a Gestión de pilotos',
    explanation: (raw) => {
      const st = trialStatusLabelEs(raw.detail);
      return raw.ok
        ? 'El piloto está preparado y listo para activar cuando se cumplan el resto de requisitos.'
        : `Estado del piloto: ${st}. Prepáralo desde Gestión de pilotos.`;
    },
  },
  trial_plan: {
    title: 'Plan de prueba elegido',
    whyNeeded:
      'El plan (General, Personalizado o Asistente IA) define el tipo de catálogo y los requisitos.',
    fixHref: () => '/tarifas?tab=pilotos',
    fixLabel: 'Elegir plan en prueba',
    explanation: (raw) => {
      if (!raw.ok || raw.detail === 'missing') {
        return 'Todavía no hay un plan de prueba seleccionado.';
      }
      return `Plan seleccionado: ${commercialPlanLabel(raw.detail)}.`;
    },
  },
  qr_entrypoint: {
    title: 'Código QR de la farmacia',
    whyNeeded:
      'El QR público permite a clientes y kiosko acceder a la farmacia durante el piloto.',
    fixHref: (id) => `/farmacias/${id}?tab=qr`,
    fixLabel: 'Abrir pestaña QR',
    explanation: (raw) =>
      raw.ok
        ? 'El código QR de acceso está generado y activo.'
        : 'Falta generar el código QR de acceso de la farmacia.',
  },
  owner_active: {
    title: 'Titular con acceso activo',
    whyNeeded:
      'Debe existir un propietario que haya completado su acceso (no basta una invitación pendiente).',
    fixHref: (id) => `/farmacias/${id}?tab=usuarios`,
    fixLabel: 'Gestionar usuarios',
    explanation: (raw) =>
      raw.ok
        ? 'Hay un titular con acceso activo a la farmacia.'
        : 'Falta un titular con acceso activo. Revisa invitaciones pendientes o reenvía la invitación.',
  },
  generic_catalog: {
    title: 'Catálogo genérico FarmaFácil',
    whyNeeded:
      'En el plan General el piloto usa el catálogo genérico FarmaFácil (100 productos).',
    fixHref: () => '/tarifas?tab=pilotos',
    fixLabel: 'Adjuntar catálogo genérico',
    explanation: (raw) => {
      if ((raw.severity ?? '').toLowerCase() === 'na') {
        return (
          raw.detail ||
          'No se exige catálogo genérico con un plan de catálogo propio.'
        );
      }
      return raw.ok
        ? raw.detail || 'Catálogo genérico completo.'
        : raw.detail ||
            'Faltan productos genéricos. Adjunta el catálogo maestro desde Pilotos.';
    },
  },
  own_catalog: {
    title: 'Catálogo propio de la farmacia',
    whyNeeded:
      'En Personalizado y Asistente IA el piloto trabaja con el catálogo de la farmacia.',
    fixHref: (id) => `/farmacias/${id}?tab=catalogo`,
    fixLabel: 'Abrir catálogo',
    explanation: (raw) => {
      if ((raw.severity ?? '').toLowerCase() === 'na') {
        return (
          raw.detail ||
          'No se exige catálogo propio con el plan General.'
        );
      }
      const counted = /^(\d+)\/(\d+) productos propios activos$/.exec(
        raw.detail ?? ''
      );
      if (raw.count != null && raw.required_count != null) {
        return `${raw.count} productos propios activos (mínimo requerido: ${raw.required_count})`;
      }
      if (counted) {
        return `${counted[1]} productos propios activos (mínimo requerido: ${counted[2]})`;
      }
      return raw.ok
        ? raw.detail || 'Hay productos propios activos.'
        : raw.detail ||
            'Importa o crea al menos un producto propio activo en el catálogo.';
    },
  },
  own_catalog_size_hint: {
    title: 'Amplitud del catálogo propio',
    whyNeeded:
      'Un catálogo más completo mejora la experiencia del piloto con clientes.',
    fixHref: (id) => `/farmacias/${id}?tab=catalogo`,
    fixLabel: 'Ampliar catálogo',
    explanation: (raw) =>
      raw.detail ||
      'Se recomienda ampliar el número de productos propios antes de activar.',
  },
  orders_entitlement: {
    title: 'Módulo de pedidos disponible',
    whyNeeded: 'El piloto necesita pedidos para operar con clientes.',
    fixHref: () => '/tarifas?tab=pilotos',
    fixLabel: 'Revisar preparación',
    explanation: (raw) =>
      raw.ok
        ? 'El módulo de pedidos está habilitado para la farmacia.'
        : 'Falta habilitar el módulo de pedidos en la preparación comercial.',
  },
  assistant_module: {
    title: 'Módulo de asistente IA',
    whyNeeded: 'Necesario para el plan Asistente IA personalizado.',
    fixHref: () => '/tarifas?tab=pilotos',
    fixLabel: 'Revisar plan en prueba',
    explanation: (raw) => {
      if ((raw.severity ?? '').toLowerCase() === 'na') {
        return 'No es obligatorio en este plan.';
      }
      return raw.ok
        ? 'El módulo de asistente está disponible.'
        : 'El módulo de asistente no está disponible en la plataforma.';
    },
  },
  assistant_settings_prepared: {
    title: 'Configuración del asistente',
    whyNeeded:
      'En Asistente IA personalizado hace falta la configuración base del asistente.',
    fixHref: (id) => `/farmacias/${id}?tab=asistente`,
    fixLabel: 'Abrir asistente',
    explanation: (raw) => {
      const sev = (raw.severity ?? '').toLowerCase();
      if (sev === 'na') {
        return raw.detail || 'No es obligatorio en este plan.';
      }
      if (sev === 'recommendation') {
        return raw.detail || 'Opcional en este plan.';
      }
      return raw.ok
        ? 'La configuración del asistente está preparada.'
        : 'Falta preparar la configuración del asistente para esta farmacia.';
    },
  },
  no_current_subscription: {
    title: 'Sin suscripción de pago en curso',
    whyNeeded:
      'No se puede activar un piloto si ya hay una suscripción comercial vigente.',
    fixHref: (id) => `/farmacias/${id}?tab=comercial`,
    fixLabel: 'Ver situación comercial',
    explanation: (raw) =>
      raw.ok
        ? 'No hay suscripción de pago en curso.'
        : 'Hay una suscripción vigente. Finalízala o elige otra farmacia.',
  },
  no_kiosk_entitlement: {
    title: 'Sin kiosko contratado de pago',
    whyNeeded:
      'Durante el piloto el kiosko puede habilitarse y vincularse en prueba. No puede quedar como complemento contratado ni generar una suscripción de pago.',
    fixHref: (id) => `/farmacias/${id}?tab=comercial`,
    fixLabel: 'Revisar módulos',
    explanation: (raw) =>
      raw.ok
        ? 'No hay kiosko contratado de pago. La prueba y la vinculación siguen permitidas.'
        : 'Hay un kiosko contratado de pago. Pásalo a prueba o desactívalo antes de activar el piloto.',
  },
  no_assistant_contracted: {
    title: 'Asistente sin contratación de pago',
    whyNeeded:
      'El piloto usa modo de prueba del asistente, no una contratación de pago.',
    fixHref: (id) => `/farmacias/${id}?tab=asistente`,
    fixLabel: 'Revisar asistente',
    explanation: (raw) =>
      raw.ok
        ? 'El asistente no está en modo contratado de pago.'
        : 'El asistente está en modo contratado. Ajústalo antes del piloto.',
  },
};

function presentOne(
  raw: RawReadinessCheck,
  ctx: PresentCtx
): PresentedReadinessCheck {
  const copy = CHECK_COPY[raw.key];
  const severity = severityOf(
    raw,
    raw.ok ? 'ok' : 'blocking'
  );
  const pending =
    !raw.ok && (severity === 'blocking' || severity === 'recommendation');

  if (!copy) {
    return {
      key: raw.key,
      title: 'Requisito adicional',
      explanation: raw.detail || (raw.ok ? 'Cumplido.' : 'Pendiente.'),
      whyNeeded: raw.required || 'Requisito de preparación del piloto.',
      severity: raw.ok ? 'ok' : severity,
      pending,
      fixHref: `/farmacias/${ctx.pharmacyId}`,
      fixLabel: 'Abrir ficha',
    };
  }

  return {
    key: raw.key,
    title: copy.title,
    explanation: copy.explanation(raw, ctx),
    whyNeeded: copy.whyNeeded,
    severity: raw.ok && severity !== 'na' ? 'ok' : severity,
    pending,
    fixHref: pending ? copy.fixHref(ctx.pharmacyId) : null,
    fixLabel: pending ? copy.fixLabel : null,
  };
}

function sortPresented(a: PresentedReadinessCheck, b: PresentedReadinessCheck): number {
  const rank = (c: PresentedReadinessCheck) => {
    if (c.severity === 'blocking' && c.pending) return 0;
    if (c.severity === 'recommendation' && c.pending) return 1;
    if (c.severity === 'ok') return 2;
    if (c.severity === 'na') return 3;
    return 4;
  };
  return rank(a) - rank(b);
}

export function presentTrialReadiness(input: {
  pharmacyId: string;
  ready: boolean;
  checks: RawReadinessCheck[];
  trialPlanSku?: string | null;
  catalogMode?: string | null;
}): ReadinessPresentation {
  const trialPlanSku =
    input.trialPlanSku === 'general' ||
    input.trialPlanSku === 'personalized' ||
    input.trialPlanSku === 'ai_personalized'
      ? input.trialPlanSku
      : null;
  const ctx: PresentCtx = {
    pharmacyId: input.pharmacyId,
    trialPlanSku,
    catalogMode: input.catalogMode ?? null,
  };

  const presented = input.checks
    .filter((c) => c.key)
    .map((c) => presentOne(c, ctx))
    .sort(sortPresented);

  const applicable = presented.filter((c) => c.severity !== 'na');
  const completed = applicable.filter((c) => !c.pending && c.severity === 'ok')
    .length;
  // Contar también recomendaciones cumplidas implícitas: severity ok
  const completedAll = applicable.filter((c) => c.severity === 'ok').length;
  const pendingBlocking = presented.filter(
    (c) => c.severity === 'blocking' && c.pending
  ).length;
  const pendingRecommendations = presented.filter(
    (c) => c.severity === 'recommendation' && c.pending
  ).length;
  const totalApplicable = applicable.length;
  const progressPercent =
    totalApplicable === 0
      ? 0
      : Math.round((completedAll / totalApplicable) * 100);

  const ready = input.ready && pendingBlocking === 0;
  const activationMessage = ready
    ? 'Puedes activar el piloto. El contador de 15 días empezará en ese momento; no se generan cobros ni se reserva plaza.'
    : pendingBlocking > 0
      ? `Todavía no se puede activar: faltan ${pendingBlocking} requisito${pendingBlocking === 1 ? '' : 's'} obligatorio${pendingBlocking === 1 ? '' : 's'}.`
      : 'Revisa las recomendaciones antes de activar.';

  return {
    ready,
    completed: completedAll,
    totalApplicable,
    pendingBlocking,
    pendingRecommendations,
    progressPercent,
    planLabel: trialPlanSku ? commercialPlanLabel(trialPlanSku) : null,
    catalogModeLabel: catalogModeLabelEs(input.catalogMode),
    activationMessage,
    checks: presented,
  };
}
