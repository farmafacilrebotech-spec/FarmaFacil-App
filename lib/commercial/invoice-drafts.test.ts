import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CommercialQuoteSnapshot } from './quote-types.ts';
import {
  buildInitialInvoiceDraft,
  buildRecurringInvoiceDraft,
  pharmacyBillingIsComplete,
} from './invoice-drafts.ts';

function snap(over: Partial<CommercialQuoteSnapshot> = {}): CommercialQuoteSnapshot {
  return {
    v: 1,
    clientName: 'Test',
    contactName: 'Ana',
    contactEmail: 'a@example.com',
    pharmacyId: 'ph1',
    pharmacyName: 'Farmacia Test',
    planId: 'general',
    planName: 'General',
    interval: 'annual',
    cohortPricing: 'launch_2027',
    kioskCount: 1,
    onsiteInstallIncluded: false,
    includeAppSignupFee: true,
    appSignupFeeCents: 19_000,
    hardwareUnitCents: 109_000,
    hardwareCents: 109_000,
    kioskLicenseMonthlyCents: 4_900,
    vatBps: 2100,
    saasAnnualDiscountBps: 1000,
    notes: null,
    validUntil: null,
    commercialConditions: [],
    breakdown: {
      oneTimeNetCents: 128_000,
      oneTimeVatCents: 26_880,
      oneTimeGrossCents: 154_880,
      planRecurringCents: 99_000,
      kioskLicenseRecurringCents: 58_800,
      recurringNetCents: 157_800,
      recurringVatCents: 33_138,
      recurringGrossCents: 190_938,
      firstYearSubscriptionCents: 157_800,
      firstYearNetCents: 285_800,
      firstYearVatCents: 60_018,
      firstYearGrossCents: 345_818,
      laterYearsRecurringNetCents: 180_000,
    },
    ...over,
  };
}

describe('invoice-drafts simulation', () => {
  it('recurring usa importes del snapshot y marca simulación', () => {
    const d = buildRecurringInvoiceDraft({
      snapshot: snap(),
      periodStart: '2027-01-01',
      billingYear: 2027,
      issuerComplete: false,
      pharmacyBillingComplete: true,
    });
    assert.equal(d.draftKind, 'recurring');
    assert.ok(d.netCents > 0);
    assert.equal(d.vatBps, 2100);
    assert.ok(d.missingFields.includes('issuer_legal_incomplete'));
    assert.match(d.notes ?? '', /BORRADOR|SIMULACI/i);
  });

  it('initial incluye alta y personalización y crédito de implantación', () => {
    const d = buildInitialInvoiceDraft({
      snapshot: snap({
        implantationCompensation: {
          originalOneTimeNetCents: 128_000,
          compensatedCents: 19_000,
          allocations: [{ paymentId: 'p1', appliedCents: 19_000 }],
        },
      }),
      issuerComplete: true,
      pharmacyBillingComplete: true,
    });
    assert.equal(d.draftKind, 'initial');
    assert.ok(d.lines.some((l) => l.code === 'implantation_credit'));
    assert.equal(d.missingFields.length, 0);
  });

  it('pharmacyBillingIsComplete exige razón, nif y domicilio', () => {
    assert.equal(
      pharmacyBillingIsComplete({
        legalName: 'SL',
        taxId: 'B1',
        fiscalAddressLine: 'Calle 1',
      }),
      true
    );
    assert.equal(
      pharmacyBillingIsComplete({ legalName: 'SL', taxId: null, fiscalAddressLine: 'x' }),
      false
    );
  });
});
