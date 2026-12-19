import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { emptyBillingForm, mapBillingRow } from './billing-profile.ts';
import {
  buildBillingFormWithSuggestions,
  pendingRequiredBillingFields,
  resolveFieldValue,
  suggestionsFromPharmacy,
} from './billing-suggestions.ts';
import {
  diffBillingRows,
  enrichBillingAuditEntry,
} from './billing-audit-display.ts';

describe('billing-suggestions', () => {
  it('sugiere desde General sin inventar campos ausentes', () => {
    const s = suggestionsFromPharmacy({
      name: 'Farmacia Aurelia',
      legal_name: null,
      cif: 'B123',
      email: 'a@test.es',
      phone: null,
      address_line: 'Calle 1',
      postal_code: null,
      city: 'Madrid',
      province: null,
      country: 'ES',
    });
    assert.equal(s.commercialName?.value, 'Farmacia Aurelia');
    assert.equal(s.legalName?.value, 'Farmacia Aurelia');
    assert.equal(s.taxId?.value, 'B123');
    assert.equal(s.adminPhone, undefined);
    assert.equal(s.establishmentPostalCode, undefined);
    assert.equal(s.fiscalAddressLine, undefined);
  });

  it('no sobrescribe valores guardados en el perfil', () => {
    const profile = mapBillingRow(
      {
        id: 'p1',
        legal_name: 'Razón Guardada SL',
        tax_id: '',
        fiscal_same_as_establishment: true,
        billing_same_as_fiscal: true,
      },
      { pharmacyId: 'ph', revealBank: false }
    );
    const { form, suggestedKeys } = buildBillingFormWithSuggestions({
      profile,
      pharmacy: {
        name: 'Aurelia',
        legal_name: 'Otra',
        cif: 'B999',
        email: 'x@y.es',
        address_line: 'Calle',
        city: 'Madrid',
        country: 'ES',
      },
    });
    assert.equal(form.legalName, 'Razón Guardada SL');
    assert.ok(!suggestedKeys.includes('legalName'));
    assert.equal(form.taxId, 'B999');
    assert.ok(suggestedKeys.includes('taxId'));
  });

  it('resolveFieldValue prioriza touched y saved', () => {
    const sug = {
      value: 'Sugerido',
      source: 'general' as const,
      sourceLabel: 'General',
    };
    assert.equal(
      resolveFieldValue({
        saved: 'Guardado',
        suggestion: sug,
        touched: false,
        manual: '',
      }).value,
      'Guardado'
    );
    assert.equal(
      resolveFieldValue({
        saved: '',
        suggestion: sug,
        touched: true,
        manual: 'Manual',
      }).value,
      'Manual'
    );
    assert.equal(
      resolveFieldValue({
        saved: '',
        suggestion: sug,
        touched: false,
        manual: '',
      }).suggested,
      true
    );
  });

  it('lista obligatorios pendientes', () => {
    const form = emptyBillingForm({ name: 'X' });
    form.legalName = 'A';
    const pending = pendingRequiredBillingFields(form);
    assert.ok(pending.some((p) => p.key === 'taxId'));
    assert.ok(!pending.some((p) => p.key === 'legalName'));
  });
});

describe('billing-audit-display', () => {
  it('enmascara IBAN en diffs y muestra actor por nombre', () => {
    const changes = diffBillingRows(
      { bank_iban: 'ES9121000418450200051332', legal_name: 'A' },
      { bank_iban: 'ES9121000418450200059999', legal_name: 'B' }
    );
    const iban = changes.find((c) => c.field === 'bank_iban');
    assert.ok(iban);
    assert.ok(!iban!.before.includes('0200051332'));
    assert.ok(iban!.before.includes('••••'));

    const enriched = enrichBillingAuditEntry(
      {
        id: 'a1',
        pharmacyId: 'ph',
        changedBy: '27d68289-aaaa-bbbb-cccc-dddddddddddd',
        changedAt: '2026-12-09T10:00:00Z',
        effectiveAt: null,
        reason: 'solicitud_propietario: cambio IBAN',
        beforeRow: { bank_iban: 'ES9121000418450200051332' },
        afterRow: { bank_iban: null },
      },
      new Map([
        [
          '27d68289-aaaa-bbbb-cccc-dddddddddddd',
          {
            id: '27d68289-aaaa-bbbb-cccc-dddddddddddd',
            fullName: null,
            firstName: 'Ana',
            lastName: 'Pérez',
            email: 'ana@test.es',
            roleLabel: 'SuperAdmin',
          },
        ],
      ])
    );
    assert.equal(enriched.actorDisplayName, 'Ana Pérez');
    assert.equal(enriched.kind, 'owner_request');
    assert.equal(enriched.actorRole, 'SuperAdmin');
    assert.equal(enriched.actorIdShort, '27d68289');
  });
});
