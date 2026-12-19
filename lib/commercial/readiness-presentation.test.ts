/**
 * npm run test:commercial-readiness
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  catalogModeLabelEs,
  pharmacyStatusLabelEs,
  presentTrialReadiness,
  trialStatusLabelEs,
} from './readiness-presentation.ts';

describe('labels ES', () => {
  it('traduce estados de farmacia, piloto y catálogo', () => {
    assert.equal(pharmacyStatusLabelEs('pending_setup'), 'Pendiente de configuración');
    assert.equal(trialStatusLabelEs('ready'), 'Preparado');
    assert.equal(trialStatusLabelEs('draft'), 'Borrador');
    assert.equal(catalogModeLabelEs('own'), 'Catálogo propio');
    assert.equal(catalogModeLabelEs('generic'), 'Catálogo genérico FarmaFácil');
  });
});

describe('presentTrialReadiness', () => {
  it('Aurelia IA / catálogo propio: no exige genéricos; prioriza pendientes', () => {
    const p = presentTrialReadiness({
      pharmacyId: 'ph-aurelia',
      ready: false,
      trialPlanSku: 'ai_personalized',
      catalogMode: 'own',
      checks: [
        {
          key: 'generic_catalog',
          ok: true,
          severity: 'na',
          detail: 'No aplica con catálogo propio',
        },
        {
          key: 'own_catalog',
          ok: false,
          severity: 'blocking',
          detail: '0/1 productos propios activos',
        },
        {
          key: 'owner_active',
          ok: true,
          severity: 'blocking',
        },
        {
          key: 'assistant_settings_prepared',
          ok: true,
          severity: 'blocking',
        },
      ],
    });

    assert.equal(p.planLabel, 'Asistente IA personalizado');
    assert.equal(p.catalogModeLabel, 'Catálogo propio');
    assert.equal(p.pendingBlocking, 1);
    assert.equal(p.ready, false);
    assert.match(p.activationMessage, /no se puede activar/i);

    const first = p.checks[0];
    assert.equal(first?.key, 'own_catalog');
    assert.equal(first?.pending, true);
    assert.ok(first?.fixHref?.includes('/farmacias/ph-aurelia'));
    assert.doesNotMatch(first?.title ?? '', /generic_catalog|own_catalog/);

    const generic = p.checks.find((c) => c.key === 'generic_catalog');
    assert.equal(generic?.severity, 'na');
    assert.equal(generic?.pending, false);
  });

  it('plan General: genéricos bloquean; propio N/A', () => {
    const p = presentTrialReadiness({
      pharmacyId: 'ph-1',
      ready: true,
      trialPlanSku: 'general',
      catalogMode: 'generic',
      checks: [
        {
          key: 'generic_catalog',
          ok: true,
          severity: 'blocking',
          detail: '100/100',
        },
        {
          key: 'own_catalog',
          ok: true,
          severity: 'na',
          detail: 'No aplica',
        },
        { key: 'owner_active', ok: true, severity: 'blocking' },
      ],
    });
    assert.equal(p.ready, true);
    assert.match(p.activationMessage, /Puedes activar/i);
    assert.equal(
      p.checks.find((c) => c.key === 'own_catalog')?.severity,
      'na'
    );
  });

  it('no expone claves técnicas en títulos', () => {
    const p = presentTrialReadiness({
      pharmacyId: 'x',
      ready: false,
      checks: [
        { key: 'qr_entrypoint', ok: false, severity: 'blocking' },
        { key: 'pharmacy_status', ok: false, severity: 'blocking', detail: 'active' },
      ],
    });
    for (const c of p.checks) {
      assert.doesNotMatch(c.title, /_/);
      assert.doesNotMatch(c.title, /entrypoint|pharmacy_status/i);
    }
    assert.match(
      p.checks.find((c) => c.key === 'pharmacy_status')?.explanation ?? '',
      /Activa/
    );
  });
});
