import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  answerAutoFaq,
  matchDeterministicAutoFaq,
  normalizeFaqMatchText,
} from './auto-faqs.ts';
import { buildPharmacyPublicContext } from './pharmacy-public-context.ts';

const ctx = buildPharmacyPublicContext({
  pharmacyId: '11111111-1111-1111-1111-111111111111',
  name: 'Farmacia Fiscal SA',
  visibleName: 'Farmacia Centro',
  addressLine: 'Calle Mayor 1',
  postalCode: '28001',
  city: 'Madrid',
  phone: '910000000',
  schedule: 'L-V 9-21',
  servicesInfo: 'Toma de tensión',
  catalogMode: 'own',
  pharmacistConsultEnabled: true,
});

describe('auto faqs', () => {
  it('normaliza texto para matching', () => {
    assert.equal(normalizeFaqMatchText('¿Cuál es vuestro horario?'), 'cual es vuestro horario');
  });

  it('responde horario publicado sin inventar', () => {
    assert.match(answerAutoFaq('hours', ctx), /L-V 9-21/);
  });

  it('indica ausencia sin inventar teléfono', () => {
    const empty = buildPharmacyPublicContext({
      pharmacyId: ctx.pharmacyId,
      visibleName: 'Farmacia Centro',
    });
    assert.match(answerAutoFaq('phone', empty), /No tengo/);
  });

  it('intercepta pregunta de horario sin OpenAI', () => {
    const hit = matchDeterministicAutoFaq('¿Cuál es vuestro horario?', ctx);
    assert.ok(hit);
    assert.equal(hit!.id, 'hours');
    assert.match(hit!.answer, /L-V 9-21/);
  });

  it('no intercepta búsquedas de producto ambiguas', () => {
    const hit = matchDeterministicAutoFaq(
      '¿Tenéis crema hidratante de farmacia?',
      ctx
    );
    assert.equal(hit, null);
  });
});
