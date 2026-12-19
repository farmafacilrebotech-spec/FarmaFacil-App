/**
 * Economía del piloto de 15 días.
 * La fianza no es ingreso comercial. Su tratamiento fiscal y contractual
 * queda pendiente de la asesoría: aquí solo se separa del cobro.
 */

import { eurosToCents } from '../tarifas/engine.ts';

export const PILOT_IMPLANTATION_CENTS = eurosToCents(190);
export const PILOT_KIOSK_DEPOSIT_CENTS = eurosToCents(680);
export const KIOSK_CUSTOMIZATION_CENTS = eurosToCents(1090);

export const PILOT_DEPOSIT_FISCAL_NOTE =
  'La fianza no se contabiliza como ingreso comercial. Su tratamiento fiscal y contractual queda pendiente de validación por la asesoría.';

export type PilotScope = 'app' | 'app_kiosk';
export type PilotContractOutcome =
  | 'contract_app'
  | 'contract_app_kiosk'
  | 'no_contract';

export type PilotOpening = {
  scope: PilotScope;
  implantationCents: number;
  depositCents: number;
  monthlyCents: 0;
  commercialIncomeCents: number;
  cashToCollectCents: number;
  customizationChargedCents: 0;
  digitalCustomization: boolean;
  physicalCustomization: false;
};

export type PilotSettlement = {
  scope: PilotScope;
  outcome: PilotContractOutcome;
  implantationKeptCents: number;
  implantationCompensatedCents: number;
  depositAppliedCents: number;
  depositRefundCents: number;
  /** Fianza que sigue siendo un pasivo, no un ingreso. */
  depositStillHeldCents: number;
  customizationPendingCents: number;
  signupStillToChargeCents: number;
  commercialIncomeOnConversionCents: number;
  kioskRecoveredInGoodCondition: boolean | null;
};

export function pilotOpening(scope: PilotScope): PilotOpening {
  const depositCents = scope === 'app_kiosk' ? PILOT_KIOSK_DEPOSIT_CENTS : 0;
  return {
    scope,
    implantationCents: PILOT_IMPLANTATION_CENTS,
    depositCents,
    monthlyCents: 0,
    commercialIncomeCents: PILOT_IMPLANTATION_CENTS,
    cashToCollectCents: PILOT_IMPLANTATION_CENTS + depositCents,
    customizationChargedCents: 0,
    digitalCustomization: scope === 'app_kiosk',
    physicalCustomization: false,
  };
}

export function settlePilot(input: {
  scope: PilotScope;
  outcome: PilotContractOutcome;
  /** Solo aplica si no contrata y hubo kiosko. Null = aún no recuperado. */
  kioskRecoveredInGoodCondition?: boolean | null;
}): PilotSettlement {
  const opening = pilotOpening(input.scope);
  const recovered = input.kioskRecoveredInGoodCondition ?? null;

  if (input.outcome === 'no_contract') {
    const canRefund = opening.depositCents > 0 && recovered === true;
    return {
      scope: input.scope,
      outcome: input.outcome,
      implantationKeptCents: opening.implantationCents,
      implantationCompensatedCents: 0,
      depositAppliedCents: 0,
      depositRefundCents: canRefund ? opening.depositCents : 0,
      depositStillHeldCents: canRefund ? 0 : opening.depositCents,
      customizationPendingCents: 0,
      signupStillToChargeCents: 0,
      commercialIncomeOnConversionCents: 0,
      kioskRecoveredInGoodCondition: recovered,
    };
  }

  if (input.outcome === 'contract_app') {
    return {
      scope: input.scope,
      outcome: input.outcome,
      implantationKeptCents: 0,
      implantationCompensatedCents: opening.implantationCents,
      depositAppliedCents: 0,
      depositRefundCents: opening.depositCents,
      depositStillHeldCents: 0,
      customizationPendingCents: 0,
      signupStillToChargeCents: 0,
      commercialIncomeOnConversionCents: 0,
      kioskRecoveredInGoodCondition: null,
    };
  }

  const depositApplied = Math.min(
    opening.depositCents,
    KIOSK_CUSTOMIZATION_CENTS
  );
  return {
    scope: input.scope,
    outcome: input.outcome,
    implantationKeptCents: 0,
    implantationCompensatedCents: opening.implantationCents,
    depositAppliedCents: depositApplied,
    depositRefundCents: 0,
    depositStillHeldCents: 0,
    customizationPendingCents: KIOSK_CUSTOMIZATION_CENTS - depositApplied,
    signupStillToChargeCents: 0,
    commercialIncomeOnConversionCents: KIOSK_CUSTOMIZATION_CENTS - depositApplied,
    kioskRecoveredInGoodCondition: null,
  };
}

/**
 * Ajusta un presupuesto de contratación para no volver a cobrar
 * la implantación ni la fianza ya separadas en el piloto.
 * La fianza aplicada reduce lo pendiente de personalización; no es ingreso.
 */
export function contractQuoteAfterPilot(input: {
  priorPilot: PilotScope;
  contractsKiosk: boolean;
  appSignupFeeCents: number;
  hardwareCents: number;
}): {
  appSignupFeeCents: number;
  hardwareCents: number;
  implantationCompensatedCents: number;
  depositAppliedCents: number;
  depositRefundCents: number;
  customizationPendingCents: number;
} {
  const settlement = settlePilot({
    scope: input.priorPilot,
    outcome: input.contractsKiosk ? 'contract_app_kiosk' : 'contract_app',
  });
  const signupCredit = Math.min(
    input.appSignupFeeCents,
    settlement.implantationCompensatedCents
  );
  const hardwareCredit = Math.min(
    input.hardwareCents,
    settlement.depositAppliedCents
  );
  return {
    appSignupFeeCents: input.appSignupFeeCents - signupCredit,
    hardwareCents: input.hardwareCents - hardwareCredit,
    implantationCompensatedCents: signupCredit,
    depositAppliedCents: hardwareCredit,
    depositRefundCents: settlement.depositRefundCents,
    customizationPendingCents: input.hardwareCents - hardwareCredit,
  };
}
