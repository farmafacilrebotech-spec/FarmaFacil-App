/**
 * PRE-05 (B5) · Presupuesto corporativo HTML.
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

/** Snapshot equivalente a buildCommercialQuoteSnapshot (sin alias @/). */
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

describe('quote-template-html · plantilla corporativa PRE-05', () => {
  it('la fuente embebida incluye héroes, ahorro, fiscalidad y evolución de cuota', () => {
    assert.ok(COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('{{ logo_src }}'));
    assert.ok(
      COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('Pago único de implantación')
    );
    assert.ok(
      COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('{{ cuota_destacada_neto }}')
    );
    assert.ok(
      COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('{% if ahorro_lanzamiento %}')
    );
    assert.ok(
      COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes(
        'Cuota mensual y descuentos (2027–2029+)'
      )
    );
    assert.ok(
      !COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('Previsión por año natural')
    );
    assert.ok(
      COMMERCIAL_QUOTE_TEMPLATE_SOURCE.includes('{{ nota_tarifa_vigente }}')
    );
    assert.ok(readFileSync(templatePath, 'utf8').includes('FarmaFácil'));
  });

  it('BHP4 mensual: implantación + cuota + ahorro; sin totales anuales en evolución', () => {
    const { snapshot, html } = renderBhp4({ interval: 'monthly' });
    assert.equal(snapshot.breakdown.firstYearGrossCents, 326216);

    for (const text of [
      '3.262,16 €',
      '2.696,00 €',
      '566,16 €',
      '1.548,80 €',
      '1.280,00 €',
      '268,80 €',
      '142,78 €',
      '118,00 €',
      '69,00 €',
      '49,00 €',
      '1.863,00 €', // ahorro lanzamiento
      'Pago único de implantación',
      'Cuota mensual',
      'Ahorro oferta Lanzamiento 2027',
      'Cuota mensual total (sin IVA)',
      'Cuota mensual total (con IVA)',
      '169,75 €',
      '221,50 €',
      '205,40 €',
      '268,02 €',
    ]) {
      assert.ok(html.includes(text), `falta ${text}`);
    }
    assert.ok(html.includes('<th>2027</th><th>2028</th><th>2029+</th>'));
    assert.ok(html.includes('IVA (21 %)'));
    assert.ok(html.includes('Pago mensual'));
    assert.ok(html.includes('Oferta Lanzamiento 2027'));
    assert.ok(html.includes('Desde 2029 se aplica la tarifa vigente'));
    // Previsión económica anual fuera del PDF.
    assert.equal(html.includes('Recurrente / año'), false);
    assert.equal(html.includes('Previsión por año natural'), false);
    assert.equal(html.includes('Total sin IVA</td>'), false);
  });

  it('BHP4 anual: software anual + kiosko mensual separados (periodicidad real)', () => {
    const { snapshot, html } = renderBhp4({ interval: 'annual' });
    assert.equal(snapshot.breakdown.firstYearGrossCents, 311188);
    for (const text of [
      '3.111,88 €',
      '1.548,80 €',
      'Cuota anual de software',
      '851,60 €', // software anual con IVA
      '59,29 €', // kiosko mensual con IVA
      'Software anual · kiosko mensual',
      'Software / mes equiv. prepago anual (sin IVA)',
      'Cuota mensual de uso del kiosko FarmaFácil',
    ]) {
      assert.ok(html.includes(text), `falta ${text}`);
    }
    // No destaca un «coste anualizado» único que mezcle kiosko.
    assert.equal(html.includes('Coste recurrente anualizado con IVA'), false);
    assert.equal(html.includes('Coste recurrente anualizado sin IVA'), false);
  });

  it('sin kiosko: no muestra fila/extra de kiosko en héroes ni evolución', () => {
    const { html } = renderBhp4({ interval: 'monthly', kioskCount: 0 });
    assert.ok(html.includes('Pago único de implantación'));
    assert.ok(html.includes('229,90 €')); // alta con IVA
    assert.equal(
      html.includes('Cuota mensual de uso del kiosko FarmaFácil (sin IVA)'),
      false
    );
  });

  it('tarifa normal: sin bloque de ahorro Lanzamiento 2027', () => {
    const { html } = renderBhp4({
      interval: 'monthly',
      cohortPricing: 'normal',
    });
    assert.equal(html.includes('Ahorro oferta Lanzamiento 2027'), false);
    assert.ok(html.includes('Tarifa normal'));
  });

  it('no incluye planes legacy ni textos del compositor / marcadores sin resolver', () => {
    for (const interval of ['monthly', 'annual'] as const) {
      const { html } = renderBhp4({ interval });
      assert.equal(/starter/i.test(html), false, 'Starter');
      assert.equal(/Escribe aquí/i.test(html), false, 'hint compositor');
      assert.equal(/data-ff-composer/i.test(html), false, 'composer attr');
      assert.equal(
        /\{\{\s*[\w.]|\{%\s*\w/.test(html),
        false,
        'marcador sin resolver'
      );
      assert.equal(/alquiler/i.test(html), false, 'alquiler');
      assert.equal(/\bundefined\b|\bnull\b|NaN/.test(html), false);
    }
  });

  it('usa «Cuota mensual de uso del kiosko FarmaFácil» y no «Uso kiosko»', () => {
    const { html } = renderBhp4();
    assert.ok(html.includes('Cuota mensual de uso del kiosko FarmaFácil'));
    assert.equal(/Uso (del )?kiosko \//.test(html), false);
  });

  it('estructura de datos coincide con el JSON de ejemplo (importes BHP4)', () => {
    const example = JSON.parse(readFileSync(examplePath, 'utf8'));
    const data = mapCommercialQuoteToTemplateData({
      referenceCode: REF,
      createdAt: CREATED,
      snapshot: snapshotFor({}),
    });
    for (const k of Object.keys(example)) {
      assert.ok(k in data, `falta clave de ejemplo ${k}`);
    }
    for (const k of [
      'referencia',
      'fecha',
      'vigencia',
      'farmacia',
      'plan',
      'modalidad',
      'oferta',
      'inicial_bruto',
      'cuota_destacada',
      'cuota_destacada_neto',
      'cuota_destacada_iva',
      'cuota_destacada_label',
      'ahorro_lanzamiento',
      'inicial_neto',
      'inicial_impuestos',
      'recurrente_anual_label',
      'recurrente_anual',
      'total_neto',
      'total_impuestos',
      'total_bruto',
      'anios',
    ]) {
      assert.deepEqual(
        (data as Record<string, unknown>)[k],
        example[k],
        `campo ${k}`
      );
    }
    assert.deepEqual(
      data.evolucion.map((r) => r.valores),
      example.evolucion.map((r: { valores: string[] }) => r.valores)
    );
    assert.deepEqual(
      data.evolucion.map((r) => r.label),
      example.evolucion.map((r: { label: string }) => r.label)
    );
    assert.equal(data.cuota_extra_label, '');
    assert.ok(data.nota_tarifa_vigente.includes('Desde 2029'));
  });

  it('escapa HTML en datos de cliente y añade nota como condición', () => {
    const { html } = renderBhp4({
      clientName: 'Farmacia <b>"X"</b> & Hijos',
      notes: '<script>alert(1)</script>',
    });
    assert.equal(html.includes('<b>"X"</b>'), false);
    assert.equal(html.includes('<script>'), false);
    assert.ok(html.includes('Farmacia &lt;b&gt;&quot;X&quot;&lt;/b&gt; &amp; Hijos'));
    assert.ok(html.includes('Nota: &lt;script&gt;'));
  });

  it('logo: opción explícita y data URI PNG oficial por defecto en Node', () => {
    const { html } = renderBhp4();
    assert.ok(html.includes('src="data:image/png;base64,TEST"'));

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
    assert.equal(/farmafacil-mark\.svg/.test(def), false);
    assert.equal(/data:image\/svg\+xml/.test(def), false);
  });

  it('formatQuoteEur agrupa miles siempre', () => {
    assert.equal(formatQuoteEur(326216), '3.262,16 €');
    assert.equal(formatQuoteEur(109000), '1.090,00 €');
    assert.equal(formatQuoteEur(0), '0,00 €');
    assert.equal(formatQuoteEur(100000000), '1.000.000,00 €');
  });
});
