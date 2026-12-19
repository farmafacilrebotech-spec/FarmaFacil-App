import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CUSTOMER_OG_IMAGE_SIZE,
  CUSTOMER_OG_INCLUDE_IMAGE,
} from './customer-link-og.ts';
import {
  buildPublicQuoteMetadata,
  buildPublicQuoteOgCopy,
  resolvePublicQuoteOgVariant,
} from './public-quote-metadata.ts';

describe('resolvePublicQuoteOgVariant', () => {
  it('A expreso pendiente', () => {
    assert.equal(
      resolvePublicQuoteOgVariant({
        ok: true,
        quoteState: 'awaiting_decision',
        canDecide: true,
        requiresDecision: true,
      }),
      'express_pending'
    );
  });

  it('B valoración ordinaria', () => {
    assert.equal(
      resolvePublicQuoteOgVariant({
        ok: true,
        quoteState: 'order_closed',
        canDecide: false,
        requiresDecision: false,
      }),
      'ordinary_valuation'
    );
  });

  it('C resuelto / caducado', () => {
    assert.equal(
      resolvePublicQuoteOgVariant({
        ok: true,
        quoteState: 'accepted',
        canDecide: false,
        requiresDecision: true,
      }),
      'resolved_consult'
    );
    assert.equal(
      resolvePublicQuoteOgVariant({
        ok: true,
        quoteState: 'expired',
        canDecide: false,
        requiresDecision: true,
      }),
      'resolved_consult'
    );
  });

  it('D token inválido', () => {
    assert.equal(resolvePublicQuoteOgVariant({ ok: false }), 'invalid');
  });
});

describe('buildPublicQuoteOgCopy / metadata', () => {
  const env = { FF_APP_ENV: 'staging' } as unknown as NodeJS.ProcessEnv;

  it('A título con ceros', () => {
    const copy = buildPublicQuoteOgCopy({
      variant: 'express_pending',
      displayNumber: '0212',
    });
    assert.equal(copy.title, 'Acepta el presupuesto del pedido #0212');
    assert.match(copy.description, /confirma si estás de acuerdo/);
  });

  it('B valoración ordinaria', () => {
    const copy = buildPublicQuoteOgCopy({
      variant: 'ordinary_valuation',
      displayNumber: '0212',
    });
    assert.equal(copy.title, 'Valoración del pedido #0212');
  });

  it('C neutral sin pedir aceptación', () => {
    const copy = buildPublicQuoteOgCopy({
      variant: 'resolved_consult',
      displayNumber: '0212',
    });
    assert.equal(copy.title, 'Consulta del pedido #0212');
    assert.ok(!/acepta/i.test(copy.title));
    assert.ok(!/confirma/i.test(copy.description));
  });

  it('D inválido sin nº ni panel staff; miniatura v2', () => {
    assert.equal(CUSTOMER_OG_INCLUDE_IMAGE, true);
    const meta = buildPublicQuoteMetadata({ ok: false, env });
    assert.equal(meta.title, 'FarmaFácil');
    assert.ok(!/#\d/.test(String(meta.title)));
    assert.ok(!/panel de gesti/i.test(JSON.stringify(meta)));
    const og = meta.openGraph as {
      images?: Array<{ width?: number; height?: number; url?: string }>;
    };
    assert.equal(og.images?.[0]?.width, CUSTOMER_OG_IMAGE_SIZE);
    assert.match(String(og.images?.[0]?.url), /farmafacil-og-v2-200\.png$/);
    const tw = meta.twitter as { card?: string };
    assert.equal(tw.card, 'summary');
    assert.ok(!/farmafacil-logo-512/i.test(JSON.stringify(meta)));
  });

  it('privacidad: sin importes / productos / farmacia / token', () => {
    const meta = buildPublicQuoteMetadata({
      ok: true,
      displayNumber: '0212',
      quoteState: 'awaiting_decision',
      canDecide: true,
      requiresDecision: true,
      env,
    });
    const blob = JSON.stringify(meta).toLowerCase();
    assert.ok(!/€|eur|champú|tel[eé]fono|token|farmacia test/.test(blob));
    const robots = meta.robots as { index: boolean };
    assert.equal(robots.index, false);
  });
});
