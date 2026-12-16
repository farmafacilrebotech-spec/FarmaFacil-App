/**
 * npm run test:commercial-prep
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  filterPharmaciesEligibleForCommercialPrep,
  isPharmacyEligibleForCommercialPrep,
  listVigenteQuotesForPharmacy,
  suggestTrialPlanFromQuote,
  trialPlanSkuFromQuotePlan,
} from './commercial-prep.ts';
import type {
  CommercialQuoteListItem,
  QuotePharmacyOption,
} from './quote-types.ts';

const aurelia: QuotePharmacyOption = {
  id: 'ph-aurelia',
  name: 'Farmacia Aurelia',
  email: 'pilar.reyesbononat+aurelia-qa@gmail.com',
  phone: '600000000',
  legalName: 'Aurelia SL',
  cif: 'B123',
  city: 'Valencia',
  province: 'Valencia',
  titularName: 'Elena Navarro Soler',
  contactEmail: 'pilar.reyesbononat+aurelia-qa@gmail.com',
  billingEmail: null,
  paymentMethod: null,
  billingPeriodicity: null,
  fiscalAddressLine: null,
  fiscalPostalCode: null,
  fiscalCity: 'Valencia',
  fiscalProvince: null,
  fiscalCountry: 'ES',
  taxId: 'B123',
  commercialName: 'Farmacia Aurelia',
  status: 'pending_setup',
  planKey: 'registered',
};

function quote(
  overrides: Partial<CommercialQuoteListItem> & { id: string }
): CommercialQuoteListItem {
  return {
    referenceCode: 'FF-PRE-TEST',
    status: 'draft',
    prospectName: null,
    pharmacyId: 'ph-aurelia',
    pharmacyName: 'Farmacia Aurelia',
    commercialSkuKey: 'ai_personalized',
    billingInterval: 'monthly',
    kioskCount: 0,
    oneTimeNetCents: 0,
    recurringNetCents: 0,
    firstYearNetCents: 0,
    firstYearGrossCents: 0,
    validUntil: null,
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T12:00:00.000Z',
    contactName: 'Elena Navarro Soler',
    contactEmail: 'pilar.reyesbononat+aurelia-qa@gmail.com',
    snapshot: null,
    history: [],
    emailSends: [],
    notes: null,
    ...overrides,
  };
}

describe('isPharmacyEligibleForCommercialPrep', () => {
  it('acepta registrada sin suscripción ni piloto activo', () => {
    assert.equal(
      isPharmacyEligibleForCommercialPrep({
        pharmacyStatus: 'pending_setup',
        planKey: 'registered',
        hasCurrentSubscription: false,
        openTrialStatus: null,
      }),
      true
    );
  });

  it('rechaza suspendida, con suscripción o piloto activo', () => {
    assert.equal(
      isPharmacyEligibleForCommercialPrep({
        pharmacyStatus: 'suspended',
        hasCurrentSubscription: false,
      }),
      false
    );
    assert.equal(
      isPharmacyEligibleForCommercialPrep({
        pharmacyStatus: 'active',
        hasCurrentSubscription: true,
      }),
      false
    );
    assert.equal(
      isPharmacyEligibleForCommercialPrep({
        pharmacyStatus: 'pending_setup',
        openTrialStatus: 'active',
      }),
      false
    );
  });

  it('permite re-preparar si el piloto ya está ready', () => {
    assert.equal(
      isPharmacyEligibleForCommercialPrep({
        pharmacyStatus: 'pending_setup',
        openTrialStatus: 'ready',
      }),
      true
    );
  });
});

describe('filterPharmaciesEligibleForCommercialPrep', () => {
  it('incluye Aurelia registrada y excluye piloto activo', () => {
    const other: QuotePharmacyOption = {
      ...aurelia,
      id: 'ph-active',
      name: 'Con piloto',
      planKey: 'starter',
    };
    const filtered = filterPharmaciesEligibleForCommercialPrep(
      [aurelia, other],
      {
        openTrialsByPharmacyId: new Map([['ph-active', 'active']]),
      }
    );
    assert.deepEqual(
      filtered.map((p) => p.id),
      ['ph-aurelia']
    );
  });
});

describe('quotes + plan suggestion', () => {
  it('lista vigentes y sugiere Asistente IA desde UZUM', () => {
    const quotes = [
      quote({
        id: 'q1',
        referenceCode: 'FF-PRE-20261209-UZUM',
        status: 'draft',
        commercialSkuKey: 'ai_personalized',
        updatedAt: '2026-12-09T15:00:00.000Z',
      }),
      quote({
        id: 'q2',
        referenceCode: 'OLD',
        status: 'cancelled',
        commercialSkuKey: 'general',
      }),
      quote({
        id: 'q3',
        pharmacyId: 'other',
        status: 'sent',
        commercialSkuKey: 'general',
      }),
    ];
    const vigentes = listVigenteQuotesForPharmacy(quotes, 'ph-aurelia');
    assert.equal(vigentes.length, 1);
    assert.equal(vigentes[0]?.referenceCode, 'FF-PRE-20261209-UZUM');
    assert.equal(suggestTrialPlanFromQuote(vigentes[0]), 'ai_personalized');
  });

  it('mapea planIds de presupuesto a SKU de prueba', () => {
    assert.equal(trialPlanSkuFromQuotePlan('personalizado'), 'personalized');
    assert.equal(
      trialPlanSkuFromQuotePlan('asistente_ia_personalizado'),
      'ai_personalized'
    );
    assert.equal(trialPlanSkuFromQuotePlan('general'), 'general');
  });
});
