import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CUSTOMER_OG_INCLUDE_IMAGE } from './customer-link-og.ts';
import {
  PUBLIC_ORDER_OG_DESCRIPTION,
  PUBLIC_ORDER_OG_GENERIC_TITLE,
  buildPublicOrderMetadata,
  publicOrderOgTitle,
} from './public-order-metadata.ts';

describe('buildPublicOrderMetadata (/o/[token])', () => {
  const env = { FF_APP_ENV: 'staging' } as unknown as NodeJS.ProcessEnv;

  it('título con nº real y ceros iniciales', () => {
    assert.equal(publicOrderOgTitle('0208'), 'Seguimiento del pedido #0208');
    const meta = buildPublicOrderMetadata({ displayNumber: '0208', env });
    assert.equal(meta.title, 'Seguimiento del pedido #0208');
    assert.equal(meta.description, PUBLIC_ORDER_OG_DESCRIPTION);
    assert.match(
      String(meta.description),
      /puedes recogerlo en tu farmacia/
    );
  });

  it('token inválido: título genérico sin nº', () => {
    const meta = buildPublicOrderMetadata({ displayNumber: null, env });
    assert.equal(meta.title, PUBLIC_ORDER_OG_GENERIC_TITLE);
    assert.ok(!/#\d/.test(String(meta.title)));
  });

  it('openGraph/twitter propios summary sin miniatura lateral (experimento)', () => {
    assert.equal(CUSTOMER_OG_INCLUDE_IMAGE, false);
    const meta = buildPublicOrderMetadata({ displayNumber: '0210', env });
    const og = meta.openGraph as {
      title?: string;
      description?: string;
      images?: unknown[];
    };
    assert.equal(og.title, 'Seguimiento del pedido #0210');
    assert.deepEqual(og.images, []);
    const tw = meta.twitter as { card?: string; title?: string; images?: unknown };
    assert.equal(tw.card, 'summary');
    assert.deepEqual(tw.images, []);
    assert.ok(!/panel de gesti/i.test(JSON.stringify(meta)));
    assert.ok(!/summary_large_image/i.test(JSON.stringify(meta)));
    assert.ok(!/farmafacil-og/i.test(JSON.stringify(meta)));
    assert.ok(!/farmafacil-logo-512/i.test(JSON.stringify(meta)));
  });

  it('noindex y sin PII / importes / productos / token', () => {
    const meta = buildPublicOrderMetadata({ displayNumber: '0208', env });
    const robots = meta.robots as { index: boolean; follow: boolean };
    assert.equal(robots.index, false);
    assert.equal(robots.follow, false);
    const blob = JSON.stringify(meta).toLowerCase();
    assert.ok(!/€|eur|tel[eé]fono|token|champú|cliente/.test(blob));
  });
});
