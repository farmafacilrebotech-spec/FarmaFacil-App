import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildPharmacyPublicContext,
  formatPharmacyPublicContextForPrompt,
} from './pharmacy-public-context.ts';
import {
  buildDefaultAssistantName,
  buildDefaultAssistantWelcome,
} from './default-settings-text.ts';

describe('pharmacy public context', () => {
  it('usa visible_name y marca campos faltantes', () => {
    const ctx = buildPharmacyPublicContext({
      pharmacyId: '11111111-1111-1111-1111-111111111111',
      name: 'Fiscal SA',
      visibleName: 'Farmacia Barrio',
    });
    assert.equal(ctx.displayName, 'Farmacia Barrio');
    assert.equal(ctx.fields.address, 'missing');
    assert.equal(ctx.fields.schedule, 'missing');
    assert.equal(ctx.promotionsAvailable, false);
  });

  it('prompt no inventa promociones ni datos ausentes', () => {
    const ctx = buildPharmacyPublicContext({
      pharmacyId: '11111111-1111-1111-1111-111111111111',
      visibleName: 'Farmacia Barrio',
      schedule: 'L-V 10-20',
    });
    const block = formatPharmacyPublicContextForPrompt(ctx);
    assert.match(block, /Horario: L-V 10-20/);
    assert.match(block, /no tienes esa información|módulo de promociones/i);
    assert.doesNotMatch(block, /no hay promociones publicadas/i);
    assert.match(block, /Dirección completa: no publicada/i);
    assert.equal(/\bCIF\b|\bNIF\b/i.test(block), false);
    assert.match(block, /credenciales/i);
  });

  it('ciudad sola no marca dirección completa disponible', () => {
    const ctx = buildPharmacyPublicContext({
      pharmacyId: '11111111-1111-1111-1111-111111111111',
      visibleName: 'Farmacia Barrio',
      city: 'Madrid',
    });
    assert.equal(ctx.fields.address, 'missing');
    assert.equal(ctx.city, 'Madrid');
  });
});

describe('default assistant settings', () => {
  it('compone nombre y bienvenida con nombre comercial', () => {
    assert.equal(
      buildDefaultAssistantName('Farmacia Barrio'),
      'Asistente de Farmacia Barrio'
    );
    assert.match(
      buildDefaultAssistantWelcome('Farmacia Barrio'),
      /Bienvenido a Farmacia Barrio/
    );
  });
});
