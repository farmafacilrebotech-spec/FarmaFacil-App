import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  PRICE_COPY,
  classifyCatalogPrice,
  classifyOrderLinePrice,
  formatCatalogPriceLabel,
  formatLinePriceLabel,
  formatOrderLineAmountLabel,
  formatOrderLinePriceLabel,
  isOrderLinePricePending,
  isPriceInformed,
  isPricePending,
} from './price-display.ts';

describe('catalog price display', () => {
  it('trata 0 y null como pendientes, no como gratis', () => {
    assert.equal(classifyCatalogPrice(0), 'pending');
    assert.equal(classifyCatalogPrice(null), 'pending');
    assert.equal(classifyCatalogPrice(undefined), 'pending');
    assert.equal(isPricePending(0), true);
    assert.equal(isPriceInformed(0), false);
    assert.equal(formatCatalogPriceLabel(0), PRICE_COPY.consultPrice);
    assert.equal(formatLinePriceLabel(0), PRICE_COPY.pendingValuation);
  });

  it('precios > 0 son informados', () => {
    assert.equal(classifyCatalogPrice(12.5), 'informed');
    assert.match(formatCatalogPriceLabel(12.5), /12/);
    assert.doesNotMatch(formatCatalogPriceLabel(12.5), /0,00/);
  });

  it('genéricos siempre consultan precio', () => {
    assert.equal(
      formatCatalogPriceLabel(99, { generic: true }),
      PRICE_COPY.consultPrice
    );
  });
});

describe('línea de pedido (mig. 106)', () => {
  it('pricePending=false → informado aunque sea 0 (Gratis)', () => {
    assert.equal(isOrderLinePricePending({ unitPrice: 0, pricePending: false }), false);
    assert.equal(
      formatOrderLinePriceLabel({ unitPrice: 0, pricePending: false }),
      PRICE_COPY.free
    );
  });

  it('pricePending=true + 0 → unknown; +PVP → estimated', () => {
    assert.equal(classifyOrderLinePrice({ unitPrice: 0, pricePending: true }), 'unknown');
    assert.equal(classifyOrderLinePrice({ unitPrice: 5, pricePending: true }), 'estimated');
    assert.equal(isOrderLinePricePending({ unitPrice: 0, pricePending: true }), true);
    assert.equal(isOrderLinePricePending({ unitPrice: 5, pricePending: true }), true);
    assert.equal(
      formatOrderLinePriceLabel({ unitPrice: 0, pricePending: true }),
      PRICE_COPY.pendingValuation
    );
    assert.match(
      formatOrderLinePriceLabel({ unitPrice: 5, pricePending: true }),
      /Est\./
    );
    assert.match(
      formatOrderLineAmountLabel({
        unitPrice: 5,
        lineTotal: 10,
        pricePending: true,
      }),
      /Est\./
    );
  });

  it('legacy (undefined): 0 → pendiente, >0 → informado', () => {
    assert.equal(isOrderLinePricePending({ unitPrice: 0 }), true);
    assert.equal(isOrderLinePricePending({ unitPrice: 2.5 }), false);
    assert.equal(
      formatOrderLinePriceLabel({ unitPrice: 0 }),
      PRICE_COPY.pendingValuation
    );
  });

  it('pricePending=false con precio inválido no cuenta como informado', () => {
    assert.equal(isOrderLinePricePending({ unitPrice: Number.NaN, pricePending: false }), true);
    assert.equal(isOrderLinePricePending({ unitPrice: -1, pricePending: false }), true);
  });
});
