/**
 * PRE-05 · Presupuesto corporativo HTML (revisión IVA-only / 1 página).
 * node --experimental-strip-types --test lib/commercial/quote-template-html.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_COMMERCIAL_TARIFF_CONFIG,
  calculateQuote,
  type BillingInterval,
  type CommercialPlanId,
  type SaasCohortPricing,
} from '../tarifas/engine.ts';
import type { CommercialQuoteSnapshot } from './quote-types.ts';
import { COMMERCIAL_QUOTE_TEMPLATE_SOURCE } from './quote-template-source.ts';
import {
  formatQuoteEur,
  mapCommercialQuoteToTemplateData,
  renderCommercialQuoteHtml,
  renderCommercialQuoteHtmlFromSnapshot,
} from './quote-template-html.ts';

const cfg = DEFAULT_COMMERCIAL_TARIFF_CONFIG;
const here = dirname(fileURLToPath(import.meta.url));
const templatePath = join(
  here,
  '../../docs/commercial/templates/FarmaFacil_plantilla_presupuesto.html'
);
const examplePath = join(
  here,
  '../../docs/commercial/templates/FarmaFacil_datos_ejemplo.json'
);

function snapshotFor(opts: {
  planId?: CommercialPlanId;
  planName?: string;
  interval?: BillingInterval;
  cohortPricing?: SaasCohortPricing;
  kioskCount?: number;
  clientName?: string;
  notes?: string | null;
}): CommercialQuoteSnapshot {
  const planId = opts.planId ?? 'personalized';
  const interval = opts.interval ?? 'monthly';
  const cohortPricing = opts.cohortPricing ?? 'launch_2027';
  const kioskCount = opts.kioskCount ?? 1;
  const q = calculateQuote(cfg, {
    planId,
    interval,
    kioskCount,
    onsiteInstallIncluded: true,
    cohortPricing,
    includeAppSignupFee: true,
  });
  return {
    v: 1,
    clientName: opts.clientName ?? 'Farmacia Nupre Personalizado',
    contactName: 'Pablo',
    contactEmail: 'pruebas@farmafacil.solutions',
    pharmacyId: null,
    pharmacyName: null,
    planId,
    planName: opts.planName ?? 'Personalizado',
    interval,
    cohortPricing,
    kioskCount,
    onsiteInstallIncluded: true,
    includeAppSignupFee: true,
    appSignupFeeCents: q.appSignupFeeCents,
    hardwareUnitCents: cfg.kioskHardwareUnitCents,
    hardwareCents: q.hardwareCents,
    kioskLicenseMonthlyCents: cfg.kioskLicenseMonthlyCents,
    vatBps: cfg.vatBps,
    saasAnnualDiscountBps: cfg.saasAnnualDiscountBps,
    notes: opts.notes ?? null,
    validUntil: '2026-12-18',
    commercialConditions: [],
    breakdown: {
      oneTimeNetCents: q.oneTimeNetCents,
      oneTimeVatCents: q.oneTimeVatCents,
      oneTimeGrossCents: q.oneTimeGrossCents,
      planRecurringCents: q.planRecurringCents,
      kioskLicenseRecurringCents: q.kioskLicenseRecurringCents,
      recurringNetCents: q.recurringNetCents,
      recurringVatCents: q.recurringVatCents,
      recurringGrossCents: q.recurringGrossCents,
      firstYearSubscriptionCents: q.firstYearSubscriptionCents,
      firstYearNetCents: q.firstYearNetCents,
      firstYearVatCents: q.firstYearVatCents,
      firstYearGrossCents: q.firstYearGrossCents,
      laterYearsRecurringNetCents: q.laterYearsRecurringNetCents,
    },
  };
}

const REF = 'FF-PRE-20261118-BHP4';
const CREATED = '2026-11-18T09:00:00.000Z';

function renderBhp4(opts: Parameters<typeof snapshotFor>[0] = {}) {
  const snapshot = snapshotFor(opts);
  return {
    snapshot,
    html: renderCommercialQuoteHtmlFromSnapshot(
      { referenceCode: REF, createdAt: CREATED, snapshot },
      { logoSrc: 'data:image/png;base64,TEST' }
    ),
  };
}

describe('quote-template-html · revisión comercial IVA-only', () => {
  it('plantilla: 1 página, héroes, ahorro único, sin previsión anual', () => {
    assert.ok(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('Pago único de implantación'));
    assert.ok(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('{{ nota_iva }}'));
    assert.ok(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('{% if ahorro_lanzamiento %}'));
    assert.ok(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('Evolución de la cuota mensual'));
    assert.equal(
      (COMMERCIAL_QUOTE_TEMPLATE_SOURCE.match(/class="page"/g) || []).length,
      1
    );
    assert.equal(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('Previsión por año natural'), false);
    assert.equal(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('Total del primer año'), false);
    assert.ok(readFileSync(templatePath, 'utf8').includes('object-fit:contain'));
  });

  it('BHP4 mensual: solo IVA, sin neto/IVA duplicados ni total anualizado', () => {
    const { html } = renderBhp4({ interval: 'monthly' });
    for (const text of [
      '1.548,80 €',
      '142,78 €',
      '2.254,23 €',
      'Pago único de implantación',
      'Cuota mensual',
      'Ahorro promocional',
      'periodo 2027–2029',
      'tarifa normal de software',
      'Todos los importes incluyen IVA (21 %)',
      '83,49 €',
      '59,29 €',
      '205,40 €',
      '268,02 €',
      'Desde 2029 se aplica la tarifa vigente',
    ]) {
      assert.ok(html.includes(text), `falta ${text}`);
    }
    assert.equal(html.includes('Sin IVA'), false);
    assert.equal(html.includes('(neto)'), false);
    assert.equal(html.includes('Total del primer año'), false);
    assert.equal(html.includes('Total mensual sin IVA'), false);
    assert.equal(html.includes('Recurrente / año'), false);
    assert.equal(html.includes('Ahorro acumulado Lanzamiento 2027'), false);
    assert.equal((html.match(/Ahorro promocional/g) || []).length, 1);
  });

  it('BHP4 anual: software anual + kiosko mensual, sin coste anualizado único', () => {
    const { html } = renderBhp4({ interval: 'annual' });
    assert.ok(html.includes('Cuota anual de software'));
    assert.ok(html.includes('851,60 €'));
    assert.ok(html.includes('59,29 €'));
    assert.ok(html.includes('Software anual · kiosko mensual'));
    assert.equal(html.includes('Coste recurrente anualizado'), false);
    assert.equal(html.includes('Total del primer año'), false);
  });

  it('sin kiosko y tarifa normal: sin ahorro ni fila kiosko', () => {
    const noKiosk = renderBhp4({ interval: 'monthly', kioskCount: 0 });
    assert.equal(
      noKiosk.html.includes('Cuota mensual de uso del kiosko FarmaFácil'),
      false
    );
    const normal = renderBhp4({ interval: 'monthly', cohortPricing: 'normal' });
    assert.equal(normal.html.includes('Ahorro promocional'), false);
  });

  it('estructura de datos coincide con el JSON de ejemplo', () => {
    const example = JSON.parse(readFileSync(examplePath, 'utf8'));
    const data = mapCommercialQuoteToTemplateData({
      referenceCode: REF,
      createdAt: CREATED,
      snapshot: snapshotFor({}),
    });
    for (const k of Object.keys(example)) {
      assert.ok(k in data, `falta clave ${k}`);
    }
    for (const k of [
      'inicial_bruto',
      'cuota_destacada',
      'cuota_destacada_label',
      'ahorro_lanzamiento',
      'ahorro_lanzamiento_nota',
      'nota_iva',
      'modalidad',
      'anios',
    ]) {
      assert.deepEqual(
        (data as Record<string, unknown>)[k],
        example[k],
        `campo ${k}`
      );
    }
    assert.deepEqual(
      data.evolucion.map((r) => ({ label: r.label, valores: r.valores })),
      example.evolucion.map((r: { label: string; valores: string[] }) => ({
        label: r.label,
        valores: r.valores,
      }))
    );
    assert.equal(data.recurrente_anual_label, '');
    assert.equal(data.nota_anualizacion, '');
  });

  it('escapa HTML y logo por defecto es PNG embebido', () => {
    const { html } = renderBhp4({
      clientName: 'Farmacia <b>"X"</b> & Hijos',
      notes: '<script>alert(1)</script>',
    });
    assert.ok(html.includes('Farmacia &lt;b&gt;&quot;X&quot;&lt;/b&gt; &amp; Hijos'));
    assert.equal(html.includes('<script>'), false);

    const data = mapCommercialQuoteToTemplateData({
      referenceCode: REF,
      createdAt: CREATED,
      snapshot: snapshotFor({}),
    });
    const def = renderCommercialQuoteHtml(data);
    assert.match(
      def,
      /<img alt="FarmaFácil" src="data:image\/png;base64,[A-Za-z0-9+/=]{80,}"/
    );
  });

  it('formatQuoteEur agrupa miles', () => {
    assert.equal(formatQuoteEur(326216), '3.262,16 €');
    assert.equal(formatQuoteEur(0), '0,00 €');
  });
});
