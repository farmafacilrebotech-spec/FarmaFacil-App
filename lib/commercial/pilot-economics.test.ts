import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  contractQuoteAfterPilot,
  pilotOpening,
  settlePilot,
} from './pilot-economics.ts';
import { eurosToCents } from '../tarifas/engine.ts';

describe('piloto de 15 días', () => {
  it('solo aplicación: 190 € y ninguna cuota', () => {
    const opening = pilotOpening('app');
    assert.equal(opening.implantationCents, eurosToCents(190));
    assert.equal(opening.depositCents, 0);
    assert.equal(opening.monthlyCents, 0);
    assert.equal(opening.commercialIncomeCents, eurosToCents(190));
    assert.equal(opening.cashToCollectCents, eurosToCents(190));
    assert.equal(opening.physicalCustomization, false);
  });

  it('aplicación y kiosko: fianza de 680 € fuera del ingreso', () => {
    const opening = pilotOpening('app_kiosk');
    assert.equal(opening.implantationCents, eurosToCents(190));
    assert.equal(opening.depositCents, eurosToCents(680));
    assert.equal(opening.commercialIncomeCents, eurosToCents(190));
    assert.equal(opening.cashToCollectCents, eurosToCents(870));
    assert.equal(opening.digitalCustomization, true);
    assert.equal(opening.physicalCustomization, false);
    assert.equal(opening.customizationChargedCents, 0);
    assert.equal(opening.monthlyCents, 0);
  });

  it('contrata solo aplicación: compensa 190 € y devuelve la fianza', () => {
    const settled = settlePilot({
      scope: 'app_kiosk',
      outcome: 'contract_app',
    });
    assert.equal(settled.implantationCompensatedCents, eurosToCents(190));
    assert.equal(settled.signupStillToChargeCents, 0);
    assert.equal(settled.depositRefundCents, eurosToCents(680));
    assert.equal(settled.depositAppliedCents, 0);
    assert.equal(settled.customizationPendingCents, 0);
    assert.equal(settled.commercialIncomeOnConversionCents, 0);
  });

  it('contrata aplicación y kiosko: 680 € a cuenta de 1.090 € y quedan 410 €', () => {
    const settled = settlePilot({
      scope: 'app_kiosk',
      outcome: 'contract_app_kiosk',
    });
    assert.equal(settled.implantationCompensatedCents, eurosToCents(190));
    assert.equal(settled.depositAppliedCents, eurosToCents(680));
    assert.equal(settled.customizationPendingCents, eurosToCents(410));
    assert.equal(settled.depositRefundCents, 0);
    assert.equal(settled.commercialIncomeOnConversionCents, eurosToCents(410));
    assert.notEqual(
      settled.commercialIncomeOnConversionCents,
      eurosToCents(680)
    );

    const quote = contractQuoteAfterPilot({
      priorPilot: 'app_kiosk',
      contractsKiosk: true,
      appSignupFeeCents: eurosToCents(190),
      hardwareCents: eurosToCents(1090),
    });
    assert.equal(quote.appSignupFeeCents, 0);
    assert.equal(quote.hardwareCents, eurosToCents(410));
    assert.equal(quote.depositAppliedCents, eurosToCents(680));
  });

  it('no contrata: conserva 190 € y devuelve la fianza al recuperar el kiosko', () => {
    const waiting = settlePilot({
      scope: 'app_kiosk',
      outcome: 'no_contract',
      kioskRecoveredInGoodCondition: false,
    });
    assert.equal(waiting.implantationKeptCents, eurosToCents(190));
    assert.equal(waiting.depositRefundCents, 0);
    assert.equal(waiting.depositStillHeldCents, eurosToCents(680));
    assert.equal(waiting.commercialIncomeOnConversionCents, 0);

    const returned = settlePilot({
      scope: 'app_kiosk',
      outcome: 'no_contract',
      kioskRecoveredInGoodCondition: true,
    });
    assert.equal(returned.implantationKeptCents, eurosToCents(190));
    assert.equal(returned.depositRefundCents, eurosToCents(680));
    assert.equal(returned.depositStillHeldCents, 0);
    assert.equal(returned.commercialIncomeOnConversionCents, 0);
  });

  it('sin fianza previa, el kiosko contratado sigue siendo 1.090 €', () => {
    const quote = contractQuoteAfterPilot({
      priorPilot: 'app',
      contractsKiosk: true,
      appSignupFeeCents: eurosToCents(190),
      hardwareCents: eurosToCents(1090),
    });
    assert.equal(quote.appSignupFeeCents, 0);
    assert.equal(quote.hardwareCents, eurosToCents(1090));
    assert.equal(quote.depositAppliedCents, 0);
    assert.equal(quote.depositRefundCents, 0);
  });
});
