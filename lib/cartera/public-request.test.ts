import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  normalizePublicPortfolioRequest,
  portfolioMatchHint,
} from './public-request.ts';

describe('solicitud pública de cartera', () => {
  it('el contacto general no concede consentimiento promocional', () => {
    const result = normalizePublicPortfolioRequest({
      nombre: 'Ana Pérez',
      farmacia: 'Farmacia Centro',
      email: 'Ana@Example.com',
      mensaje: 'Quiero información',
      formulario: 'contacto',
      consentimientoPromocional: true,
      source: 'contacto',
      submittedAt: '2026-12-19T10:00:00.000Z',
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.payload.email, 'ana@example.com');
    assert.equal(result.payload.consentimientoPromocional, false);
    assert.equal(result.payload.aceptaInformacion, true);
    assert.equal(result.payload.source, 'contacto');
  });

  it('la solicitud comercial exige privacidad y conserva el origen', () => {
    const denied = normalizePublicPortfolioRequest({
      nombre: 'Ana Pérez',
      email: 'ana@example.com',
      mensaje: 'Piloto',
      formulario: 'comercial',
      aceptaInformacion: false,
    });
    assert.equal(denied.ok, false);

    const accepted = normalizePublicPortfolioRequest({
      nombre: 'Ana Pérez',
      farmacia: 'Farmacia Centro',
      email: 'ana@example.com',
      mensaje: 'Piloto',
      formulario: 'comercial',
      aceptaInformacion: true,
      consentimientoPromocional: true,
      origen: 'google',
      medio: 'cpc',
      campana: 'piloto',
      source: 'landing',
    });
    assert.equal(accepted.ok, true);
    if (!accepted.ok) return;
    assert.equal(accepted.payload.consentimientoPromocional, true);
    assert.equal(accepted.payload.origen, 'google');
    assert.equal(accepted.payload.campana, 'piloto');
  });

  it('un email repetido en varias cuentas no fusiona farmacias', () => {
    assert.equal(
      portfolioMatchHint({ taxId: '', pharmacyName: '', emailAccountCount: 2 }),
      'new_account'
    );
    assert.equal(
      portfolioMatchHint({
        taxId: 'B123',
        pharmacyName: 'Otra',
        emailAccountCount: 2,
      }),
      'tax_id'
    );
    assert.equal(
      portfolioMatchHint({
        taxId: '',
        pharmacyName: 'Farmacia Centro',
        emailAccountCount: 2,
      }),
      'pharmacy_and_email'
    );
  });
});
