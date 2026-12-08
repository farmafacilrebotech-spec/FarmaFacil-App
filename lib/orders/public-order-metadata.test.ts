import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CUSTOMER_OG_IMAGE_PATH,
  CUSTOMER_OG_IMAGE_SIZE,
  CUSTOMER_OG_INCLUDE_IMAGE,
} from './customer-link-og.ts';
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

  it('openGraph/twitter summary + miniatura circular v2 (WA requiere imagen)', () => {
    assert.equal(CUSTOMER_OG_INCLUDE_IMAGE, true);
    const meta = buildPublicOrderMetadata({ displayNumber: '0210', env });
    const og = meta.openGraph as {
      title?: string;
      description?: string;
      images?: Array<{ url: string; width?: number; height?: number; type?: string }>;
    };
    assert.equal(og.title, 'Seguimiento del pedido #0210');
    assert.equal(og.images?.[0]?.width, CUSTOMER_OG_IMAGE_SIZE);
    assert.equal(og.images?.[0]?.height, CUSTOMER_OG_IMAGE_SIZE);
    assert.equal(og.images?.[0]?.type, 'image/png');
    assert.match(og.images![0].url, new RegExp(`${CUSTOMER_OG_IMAGE_PATH}$`));
    assert.match(og.images![0].url, /^https:\/\/farmafacil-staging/);
    const tw = meta.twitter as { card?: string; title?: string };
    assert.equal(tw.card, 'summary');
    assert.ok(!/panel de gesti/i.test(JSON.stringify(meta)));
    assert.ok(!/summary_large_image/i.test(JSON.stringify(meta)));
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
