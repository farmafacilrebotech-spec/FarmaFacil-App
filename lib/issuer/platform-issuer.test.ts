import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  issuerLegalCompleteness,
  maskIban,
  partyFromIssuerProfile,
} from './platform-issuer.ts';

describe('platform-issuer', () => {
  it('maskIban no revela el centro', () => {
    assert.equal(maskIban('ES9121000418450200051332'), 'ES91 •••• •••• 1332');
    assert.equal(maskIban(null), null);
  });

  it('entityConfirmed solo si legales completos', () => {
    const incomplete = partyFromIssuerProfile({
      commercial_name: 'FarmaFácil',
      legal_name: null,
      tax_id: null,
    });
    assert.equal(incomplete.entityConfirmed, false);

    const complete = partyFromIssuerProfile({
      legal_name: 'ReBoTech Solutions, S.L.',
      tax_id: 'B00000000',
      fiscal_address: 'Calle X',
      representative_name: 'Ana',
      representative_nif: '12345678A',
      representative_title: 'Administradora',
    });
    assert.equal(complete.entityConfirmed, true);
    assert.equal(
      issuerLegalCompleteness({
        legal_name: 'X',
        tax_id: 'B',
        fiscal_address: 'Y',
        representative_name: 'A',
        representative_nif: 'N',
        representative_title: 'C',
      }).complete,
      true
    );
  });
});
