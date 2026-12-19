import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  filterQuotePharmacies,
  suggestionsFromPharmacyOption,
} from './quote-suggestions.ts';
import type { QuotePharmacyOption } from './quote-types.ts';

const aurelia: QuotePharmacyOption = {
  id: '16f7daa3-be3b-4572-a9a2-c480d8f896fe',
  name: 'Farmacia Aurelia',
  email: 'pilar.reyesbononat+aurelia-qa@gmail.com',
  legalName: 'Elena Navarro Soler',
  cif: '00000903Y',
  city: 'Alicante',
  province: 'Alicante',
  titularName: 'Elena Navarro Soler',
  contactEmail: 'pilar.reyesbononat+aurelia-qa@gmail.com',
  billingEmail: 'pilar.reyesbononat+aurelia-qa@gmail.com',
  paymentMethod: 'direct_debit',
  billingPeriodicity: 'monthly',
  fiscalAddressLine: 'Avenida del Sol QA, 18',
  fiscalPostalCode: '03001',
  fiscalCity: 'Alicante',
  fiscalProvince: 'Alicante',
  fiscalCountry: 'ES',
  taxId: '00000903Y',
  commercialName: 'Farmacia Aurelia',
};

describe('quote-suggestions', () => {
  it('sugiere titular Elena y no inventa Maria', () => {
    const s = suggestionsFromPharmacyOption(aurelia);
    assert.equal(s.contactName?.value, 'Elena Navarro Soler');
    assert.equal(s.paymentMethod?.value, 'direct_debit');
    assert.ok(s.fiscalAddress?.value.includes('Avenida del Sol'));
  });

  it('filtra por NIF, titular y localidad', () => {
    const list = filterQuotePharmacies([aurelia], '00000903Y');
    assert.equal(list.length, 1);
    assert.equal(filterQuotePharmacies([aurelia], 'Valencia').length, 0);
    assert.equal(filterQuotePharmacies([aurelia], 'Elena').length, 1);
  });
});
