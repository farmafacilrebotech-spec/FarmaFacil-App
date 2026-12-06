import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  PUBLIC_ORDER_OG_DESCRIPTION,
  PUBLIC_ORDER_OG_TITLE,
  buildPublicOrderMetadata,
} from './public-order-metadata.ts';

describe('buildPublicOrderMetadata (/o/[token])', () => {
  const env = { FF_APP_ENV: 'staging' } as unknown as NodeJS.ProcessEnv;
  const meta = buildPublicOrderMetadata(env);

  it('título y descripción acordados', () => {
    assert.equal(meta.title, 'FarmaFácil · Seguimiento de pedido');
    assert.equal(
      meta.description,
      'Consulta el estado de tu pedido y cuándo está listo para recoger en tu farmacia'
    );
    assert.equal(PUBLIC_ORDER_OG_TITLE, meta.title);
    assert.equal(PUBLIC_ORDER_OG_DESCRIPTION, meta.description);
  });

  it('openGraph y twitter propios (no heredan panel staff)', () => {
    const og = meta.openGraph as { title?: string; description?: string; images?: unknown };
    assert.equal(og.title, PUBLIC_ORDER_OG_TITLE);
    assert.equal(og.description, PUBLIC_ORDER_OG_DESCRIPTION);
    const tw = meta.twitter as { title?: string };
    assert.equal(tw.title, PUBLIC_ORDER_OG_TITLE);
    assert.ok(!/panel de gesti/i.test(JSON.stringify(meta)));
  });

  it('imagen absoluta (WhatsApp) y noindex', () => {
    const og = meta.openGraph as { images: Array<{ url: string }> };
    assert.match(og.images[0].url, /^https:\/\/.+\/images\/logos\/farmafacil-logo-512\.png$/);
    const robots = meta.robots as { index: boolean; follow: boolean };
    assert.equal(robots.index, false);
    assert.equal(robots.follow, false);
  });

  it('sin PII / importes / productos / token', () => {
    const blob = JSON.stringify(meta).toLowerCase();
    assert.ok(!/€|eur|pedido #|tel[eé]fono|token/.test(blob.replace('seguimiento de pedido', '')));
  });
});
