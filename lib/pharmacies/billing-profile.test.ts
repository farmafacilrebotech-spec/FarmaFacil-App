import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  effectiveFiscalAddress,
  formToDbRow,
  mapBillingRow,
  emptyBillingForm,
} from './billing-profile.ts';

describe('billing-profile', () => {
  it('enmascara IBAN si revealBank=false', () => {
    const p = mapBillingRow(
      {
        id: '1',
        bank_iban: 'ES9121000418450200051332',
        legal_name: 'Farma SA',
        fiscal_same_as_establishment: true,
        establishment_address_line: 'Calle 1',
        billing_same_as_fiscal: true,
      },
      { pharmacyId: 'ph', revealBank: false }
    );
    assert.equal(p.bankIban, null);
    assert.ok(p.bankIbanMasked?.includes('••••'));
  });

  it('fiscal same as establishment', () => {
    const p = mapBillingRow(
      {
        fiscal_same_as_establishment: true,
        establishment_address_line: 'Est 1',
        establishment_city: 'Madrid',
        fiscal_address_line: 'Otro',
        billing_same_as_fiscal: true,
      },
      { pharmacyId: 'ph', revealBank: false }
    );
    const fiscal = effectiveFiscalAddress(p);
    assert.equal(fiscal.addressLine, 'Est 1');
    assert.equal(fiscal.city, 'Madrid');
  });

  it('formToDbRow conserva IBAN existente si el form llega vacío', () => {
    const form = emptyBillingForm({ name: 'F' });
    form.legalName = 'F SL';
    form.bankIban = '';
    const row = formToDbRow(form, 'u1', {
      keepExistingIban: 'ES9121000418450200051332',
    });
    assert.equal(row.bank_iban, 'ES9121000418450200051332');
  });
});
