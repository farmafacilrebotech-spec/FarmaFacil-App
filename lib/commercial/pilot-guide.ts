/**
 * Pasos de la guía de piloto. No crea filas ni arranca el contador.
 */

import {
  summarizeConceptPayments,
  type ConceptMoneySummary,
} from './implantation-payments.ts';
import { settlePilot, type PilotScope } from './pilot-economics.ts';
import type { PilotTrialPlanSku } from './pilots-queries.ts';

export type PilotGuideStepId =
  | 'config'
  | 'economics'
  | 'prep'
  | 'activation'
  | 'kiosk'
  | 'close';

export type PilotGuideStepState = 'done' | 'pending' | 'na';

export type PilotGuidePayment = {
  concept: 'app_setup' | 'kiosk_customization' | 'kiosk_deposit';
  amountPaidCents: number;
  paymentStatus: string;
  isSimulation?: boolean;
};

export type PilotMoneyLine = ConceptMoneySummary;

export type PilotGuideInput = {
  trialStatus: string | null;
  planSku: PilotTrialPlanSku | null;
  scope: PilotScope | null;
  payments: PilotGuidePayment[];
  ownerActive: boolean;
  catalogReady: boolean;
  assistantReady: boolean | null;
  requirementsReady: boolean;
  kioskServiceEnabled: boolean;
  kioskDeviceLinked: boolean;
  kioskAssetLinked: boolean;
};

export type PilotGuideStep = {
  id: PilotGuideStepId;
  title: string;
  state: PilotGuideStepState;
  detail: string;
};

const OPEN_EDITABLE = new Set(['draft', 'ready']);
const STARTED = new Set(['active', 'extended', 'ended', 'converted']);
const CLOSED = new Set(['ended', 'converted', 'cancelled']);

export function pilotConfigIsEditable(trialStatus: string | null): boolean {
  return trialStatus == null || OPEN_EDITABLE.has(trialStatus);
}

export function pilotMoneyLines(
  scope: PilotScope | null,
  payments: PilotGuidePayment[],
  includeSimulation = false
): PilotMoneyLine[] {
  if (!scope) return [];
  const lines = [
    summarizeConceptPayments({
      concept: 'app_setup',
      payments,
      includeSimulation,
    }),
  ];
  if (scope === 'app_kiosk') {
    lines.push(
      summarizeConceptPayments({
        concept: 'kiosk_deposit',
        payments,
        includeSimulation,
      })
    );
  }
  return lines;
}

function moneyIsSettled(lines: PilotMoneyLine[]): boolean {
  return (
    lines.length > 0 &&
    lines.every(
      (line) =>
        line.pendingCents === 0 &&
        line.excessCents === 0 &&
        line.activeCount <= 1
    )
  );
}

export function buildPilotGuide(input: PilotGuideInput & {
  includeSimulation?: boolean;
}): {
  editable: boolean;
  steps: PilotGuideStep[];
  money: PilotMoneyLine[];
} {
  const editable = pilotConfigIsEditable(input.trialStatus);
  const configured = Boolean(input.planSku && input.scope && input.trialStatus);
  const money = pilotMoneyLines(
    input.scope,
    input.payments,
    input.includeSimulation === true
  );
  const economicsDone = configured && moneyIsSettled(money);
  const assistantOk = input.assistantReady !== false;
  const prepDone =
    configured && input.ownerActive && input.catalogReady && assistantOk;
  const started = input.trialStatus != null && STARTED.has(input.trialStatus);
  const closed = input.trialStatus != null && CLOSED.has(input.trialStatus);
  const kioskApplies = input.scope === 'app_kiosk';
  const kioskDone =
    kioskApplies &&
    input.kioskServiceEnabled &&
    input.kioskDeviceLinked &&
    input.kioskAssetLinked;
  const kioskDetail = !kioskApplies
    ? 'Este piloto es solo de la aplicación.'
    : kioskDone
      ? 'Servicio, dispositivo y equipo KSK listos.'
      : !input.kioskServiceEnabled
        ? 'Falta habilitar el servicio de kiosko.'
        : !input.kioskDeviceLinked
          ? 'Falta vincular el dispositivo.'
          : 'Falta asociar el equipo físico KSK.';

  const steps: PilotGuideStep[] = [
    {
      id: 'config',
      title: 'Configuración',
      state: configured ? 'done' : 'pending',
      detail: configured
        ? 'Plan y modalidad guardados.'
        : 'Elige el plan y si el piloto incluye kiosko.',
    },
    {
      id: 'economics',
      title: 'Condiciones económicas',
      state: !input.scope ? 'pending' : economicsDone ? 'done' : 'pending',
      detail: !input.scope
        ? 'Aparecen al elegir la modalidad.'
        : economicsDone
          ? 'Base, IVA y cobro cuadran.'
          : money.some((line) => line.activeCount > 1)
            ? 'Hay más de un pago del mismo concepto.'
            : 'Revisa la base, el IVA, lo abonado y lo pendiente.',
    },
    {
      id: 'prep',
      title: 'Preparación',
      state: prepDone ? 'done' : 'pending',
      detail: prepDone
        ? 'Titular, catálogo y asistente listos.'
        : 'Falta el titular, el catálogo o el asistente.',
    },
    {
      id: 'activation',
      title: 'Activación',
      state: started ? 'done' : 'pending',
      detail: started
        ? 'Los 15 días ya han empezado.'
        : input.requirementsReady
          ? 'Puedes iniciar los 15 días cuando quieras.'
          : 'Todavía faltan requisitos para iniciar los 15 días.',
    },
    {
      id: 'kiosk',
      title: 'Kiosko',
      state: !kioskApplies ? 'na' : kioskDone ? 'done' : 'pending',
      detail: kioskDetail,
    },
    {
      id: 'close',
      title: 'Finalización',
      state: closed ? 'done' : 'pending',
      detail: closed
        ? 'El piloto está cerrado.'
        : 'Contratación, devolución de la fianza o cierre sin contratar.',
    },
  ];

  return { editable, steps, money };
}

export function pilotClosePreview(scope: PilotScope): Array<{
  title: string;
  lines: string[];
}> {
  const app = settlePilot({ scope, outcome: 'contract_app' });
  const both = settlePilot({ scope, outcome: 'contract_app_kiosk' });
  const keep = settlePilot({
    scope,
    outcome: 'no_contract',
    kioskRecoveredInGoodCondition: true,
  });
  const euros = (cents: number) => `${cents / 100} €`;
  return [
    {
      title: 'Contrata solo la aplicación',
      lines: [
        `Se descuentan ${euros(app.implantationCompensatedCents)} de la implantación.`,
        app.depositRefundCents > 0
          ? `Se devuelve la fianza de ${euros(app.depositRefundCents)}.`
          : 'No hay fianza que devolver.',
      ],
    },
    {
      title: 'Contrata aplicación y kiosko',
      lines: [
        `Se descuentan ${euros(both.implantationCompensatedCents)} de la implantación.`,
        both.depositAppliedCents > 0
          ? `La fianza se aplica a la personalización. Quedan ${euros(both.customizationPendingCents)}.`
          : 'No hay fianza que aplicar.',
      ],
    },
    {
      title: 'No contrata',
      lines: [
        `Se conservan ${euros(keep.implantationKeptCents)} de implantación.`,
        keep.depositRefundCents > 0
          ? 'La fianza se devuelve cuando el kiosko se recupera en buen estado.'
          : 'No hay fianza que devolver.',
      ],
    },
  ];
}
