import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  answerAutoFaq,
  buildGoogleMapsUrl,
  matchDeterministicAutoFaq,
  matchDeterministicCustomFaq,
  normalizeFaqMatchText,
} from './auto-faqs.ts';
import {
  buildPharmacyPublicContext,
  formatPharmacyAddress,
} from './pharmacy-public-context.ts';

const ctx = buildPharmacyPublicContext({
  pharmacyId: '11111111-1111-1111-1111-111111111111',
  name: 'Farmacia Fiscal SA',
  visibleName: 'Farmacia Centro',
  addressLine: 'Calle Mayor 1',
  postalCode: '28001',
  city: 'Madrid',
  phone: '910000000',
  whatsapp: '600111222',
  schedule: 'L-V 9-21',
  servicesInfo: 'Toma de tensión',
  catalogMode: 'own',
  pharmacistConsultEnabled: true,
});

describe('auto faqs', () => {
  it('normaliza texto para matching', () => {
    assert.equal(
      normalizeFaqMatchText('¿Cuál es vuestro horario?'),
      'cual es vuestro horario'
    );
  });

  it('responde horario publicado sin inventar', () => {
    assert.match(answerAutoFaq('hours', ctx).answer, /L-V 9-21/);
  });

  it('indica ausencia sin inventar teléfono', () => {
    const empty = buildPharmacyPublicContext({
      pharmacyId: ctx.pharmacyId,
      visibleName: 'Farmacia Centro',
    });
    assert.match(answerAutoFaq('phone', empty).answer, /No tengo/);
  });

  it('no trata la ciudad como dirección completa ni inventa Maps', () => {
    const cityOnly = buildPharmacyPublicContext({
      pharmacyId: ctx.pharmacyId,
      visibleName: 'Farmacia Centro',
      city: 'Madrid',
    });
    assert.equal(buildGoogleMapsUrl(cityOnly), null);
    assert.match(answerAutoFaq('location', cityOnly).answer, /dirección completa|mostrador/i);
    assert.equal(answerAutoFaq('location', cityOnly).actions.length, 0);
  });

  it('añade Maps/tel/WhatsApp con datos verificados', () => {
    const loc = answerAutoFaq('location', ctx, { channel: 'customer_portal' });
    assert.ok(loc.actions.some((a) => a.kind === 'link' && a.href?.includes('google.com/maps')));
    const phone = answerAutoFaq('phone', ctx);
    assert.ok(phone.actions.some((a) => a.kind === 'tel'));
    assert.ok(phone.actions.some((a) => a.kind === 'whatsapp' && a.href?.includes('wa.me')));
  });

  it('en kiosko usa QR para Maps', () => {
    const loc = answerAutoFaq('how_to_arrive', ctx, { channel: 'kiosk' });
    assert.ok(loc.actions.some((a) => a.kind === 'maps_qr' && a.qrValue));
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

  it('no usa una FAQ personalizada por una sola palabra genérica', () => {
    const hit = matchDeterministicCustomFaq(
      'Busco un producto ficticio XYZ123 de prueba.',
      [
        {
          question: '¿Cual es el horario de prueba?',
          answer: 'Horario ficticio QA',
        },
      ]
    );
    assert.equal(hit, null);
  });

  it('resuelve FAQ personalizada sin OpenAI', () => {
    const hit = matchDeterministicCustomFaq(
      '¿Ofrecéis sistemas personalizados de dosificación?',
      [
        {
          question: '¿Ofrecéis sistemas personalizados de dosificación (SPD)?',
          answer: 'Sí, consulta en mostrador para el servicio SPD.',
        },
      ]
    );
    assert.ok(hit);
    assert.match(hit!.answer, /SPD/);
  });

  it('responde saludo sin OpenAI', () => {
    const hit = matchDeterministicAutoFaq('Hola', ctx);
    assert.ok(hit);
    assert.equal(hit!.id, 'greeting');
  });

  it('en kiosko la FAQ de consulta deriva al mostrador', () => {
    const a = answerAutoFaq('consult_pharmacist', ctx, { channel: 'kiosk' });
    assert.match(a.answer, /mostrador/i);
    assert.equal(a.actions.length, 0);
  });

  it('lista servicios de forma legible', () => {
    const multi = buildPharmacyPublicContext({
      pharmacyId: ctx.pharmacyId,
      visibleName: 'Farmacia Centro',
      addressLine: 'Calle Mayor 1',
      postalCode: '28001',
      city: 'Madrid',
      phone: '910000000',
      servicesInfo: 'Toma de tensión; Análisis de orina; SPD',
    });
    assert.match(answerAutoFaq('services', multi).answer, /· Toma de tensión/);
  });

  it('no repite provincia si coincide con ciudad', () => {
    const same = buildPharmacyPublicContext({
      pharmacyId: ctx.pharmacyId,
      visibleName: 'Farmacia Centro',
      addressLine: 'Calle Mayor 1',
      postalCode: '28001',
      city: 'Madrid',
      province: 'Madrid',
    });
    const addr = formatPharmacyAddress(same) ?? '';
    assert.equal((addr.match(/Madrid/g) || []).length, 1);
  });

  it('distingue pedido ahora vs pedido desde casa', () => {
    const home = matchDeterministicAutoFaq(
      '¿Puedo encargar productos desde casa?',
      ctx,
      { channel: 'kiosk', publicId: '2mo6cq0yjss6ratr' }
    );
    assert.ok(home);
    assert.equal(home!.id, 'order_from_home');
    assert.ok(home!.actions.some((a) => a.kind === 'entrypoint_qr' && a.qrValue));
    assert.doesNotMatch(home!.answer, /catálogo del kiosko y enviar/i);

    const now = matchDeterministicAutoFaq('¿Cómo puedo hacer un pedido?', ctx, {
      channel: 'kiosk',
      publicId: '2mo6cq0yjss6ratr',
    });
    assert.ok(now);
    assert.equal(now!.id, 'how_to_order');
    assert.ok(now!.actions.some((a) => a.kind === 'catalog' && a.href === '/k/catalogo'));
  });

  it('reconoce app, guardar farmacia y pendientes', () => {
    const app = matchDeterministicAutoFaq('¿Tenéis aplicación?', ctx, {
      channel: 'kiosk',
      publicId: 'abc123',
    });
    assert.equal(app?.id, 'mobile_app');

    const save = matchDeterministicAutoFaq(
      '¿Cómo guardo esta farmacia?',
      ctx,
      { channel: 'kiosk', publicId: 'abc123' }
    );
    assert.equal(save?.id, 'save_pharmacy');

    const pending = matchDeterministicAutoFaq('¿Hacéis pendientes?', ctx, {
      channel: 'kiosk',
      publicId: 'abc123',
    });
    assert.equal(pending?.id, 'pending_orders');
  });

  it('reconoce variantes naturales de horario y servicios', () => {
    assert.equal(
      matchDeterministicAutoFaq('¿A qué hora cerráis?', ctx)?.id,
      'hours'
    );
    assert.equal(
      matchDeterministicAutoFaq('¿Abrís los sábados?', ctx)?.id,
      'hours'
    );
    assert.equal(
      matchDeterministicAutoFaq('¿Qué servicios ofrecéis?', ctx)?.id,
      'services'
    );
    assert.equal(
      matchDeterministicAutoFaq('¿Cómo funciona FarmaFácil?', ctx)?.id,
      'how_farmafacil'
    );
    assert.equal(
      matchDeterministicAutoFaq('¿Tenéis promociones?', ctx)?.id,
      'promotions'
    );
  });

  it('en portal ofrece enlaces y no QR de entrypoint', () => {
    const home = answerAutoFaq('order_from_home', ctx, {
      channel: 'customer_portal',
      publicId: '2mo6cq0yjss6ratr',
    });
    assert.ok(home.actions.some((a) => a.kind === 'catalog'));
    assert.ok(home.actions.every((a) => a.kind !== 'entrypoint_qr'));
  });
});
