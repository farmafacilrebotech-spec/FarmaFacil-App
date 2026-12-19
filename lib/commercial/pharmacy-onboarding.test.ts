import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  COMMERCIAL_ONBOARDING_PLAN_CODES,
  COMMERCIAL_PILOT_DURATION_DAYS,
  COMMERCIAL_PILOT_MASTER_CATALOG_COUNT,
  COMMERCIAL_PREP_RPC,
  LEGACY_CREATE_PHARMACY_RPC,
  REGISTERED_CREATE_PHARMACY_RPC,
  buildLegacyToCommercialPilotConversionPlan,
  classifyPharmacyCommercialShape,
  expectedPrepOutcome,
  expectedRegisteredOutcome,
  listOnboardingModalities,
  resolveCreatePharmacyRoute,
} from './pharmacy-onboarding.ts';
import {
  inviteBlockMessageForMembership,
  resolveInviteAgainstExistingMembership,
} from '../pharmacies/membership-invite-state.ts';

describe('alta comercial SuperAdmin', () => {
  it('Registrada crea vía RPC 134 sin reloj ni catálogo', () => {
    const route = resolveCreatePharmacyRoute('registrada');
    assert.equal(route.ok, true);
    if (!route.ok) return;
    assert.equal(route.rpc, REGISTERED_CREATE_PHARMACY_RPC);
    assert.equal(route.startsClock, false);

    const reg = expectedRegisteredOutcome();
    assert.equal(reg.planLabel, 'Ninguno');
    assert.equal(reg.subscriptionId, null);
    assert.equal(reg.trialStatus, null);
    assert.equal(reg.entitlements, 'none');
  });

  it('Piloto crea vía prep sin iniciar reloj', () => {
    const route = resolveCreatePharmacyRoute('piloto');
    assert.equal(route.ok, true);
    if (!route.ok) return;
    assert.equal(route.rpc, COMMERCIAL_PREP_RPC);
    assert.equal(route.startsClock, false);
    assert.notEqual(route.rpc, LEGACY_CREATE_PHARMACY_RPC);

    const prep = expectedPrepOutcome();
    assert.equal(prep.clockStarted, false);
    assert.equal(prep.subscriptionId, null);
    assert.equal(prep.trialStatus, 'ready');
    assert.equal(prep.masterCatalogMin, COMMERCIAL_PILOT_MASTER_CATALOG_COUNT);
  });

  it('tras activación la duración esperada es 15 días', () => {
    assert.equal(COMMERCIAL_PILOT_DURATION_DAYS, 15);
    assert.equal(expectedPrepOutcome().pilotDaysAfterActivate, 15);
  });

  it('modalidades: Registrada y Piloto creatables; G/P/IA no', () => {
    const modalities = listOnboardingModalities();
    assert.equal(modalities.length, 5);
    assert.deepEqual(COMMERCIAL_ONBOARDING_PLAN_CODES[0], 'registrada');
    assert.deepEqual(
      modalities.filter((m) => m.creatable).map((m) => m.planCode),
      ['registrada', 'piloto']
    );
    for (const m of modalities.filter(
      (x) => x.planCode !== 'piloto' && x.planCode !== 'registrada'
    )) {
      assert.equal(m.creatable, false);
    }
    for (const m of modalities) {
      assert.doesNotMatch(m.summary, /ff_assign|ff_create|\bready\b|readiness/i);
      assert.doesNotMatch(m.label, /Starter|Business|Enterprise/i);
    }
  });

  it('G/P/IA no son alta directa', () => {
    for (const code of [
      'general',
      'personalizado',
      'asistente_ia_personalizado',
    ] as const) {
      const r = resolveCreatePharmacyRoute(code);
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.equal(r.code, 'use_assign_not_create');
        assert.match(r.error, /asign|Contrataci|Registra/i);
      }
    }
  });

  it('compatibilidad: distingue registered, legacy 30d y prep comercial', () => {
    const registered = classifyPharmacyCommercialShape({
      hasCommercialTrial: false,
      commercialTrialStatus: null,
      subscriptionStatus: null,
      trialStart: null,
      trialEnd: null,
      genericProductCount: 0,
      planKey: 'registered',
    });
    assert.equal(registered.shape, 'registered');
    assert.equal(registered.clockStarted, false);

    const legacy = classifyPharmacyCommercialShape({
      hasCommercialTrial: false,
      commercialTrialStatus: null,
      subscriptionStatus: 'trialing',
      trialStart: '2026-10-21T14:55:10.037Z',
      trialEnd: '2026-11-20T14:55:10.037Z',
      genericProductCount: 0,
    });
    assert.equal(legacy.shape, 'legacy_trial_30d');
    assert.equal(legacy.clockStarted, true);

    const prep = classifyPharmacyCommercialShape({
      hasCommercialTrial: true,
      commercialTrialStatus: 'ready',
      subscriptionStatus: null,
      trialStart: null,
      trialEnd: null,
      genericProductCount: 100,
    });
    assert.equal(prep.shape, 'commercial_prep');
    assert.equal(prep.clockStarted, false);

    const active = classifyPharmacyCommercialShape({
      hasCommercialTrial: true,
      commercialTrialStatus: 'active',
      subscriptionStatus: 'trialing',
      trialStart: '2026-10-21T00:00:00.000Z',
      trialEnd: '2026-11-05T00:00:00.000Z',
      genericProductCount: 100,
    });
    assert.equal(active.shape, 'commercial_active');
    assert.equal(active.clockStarted, true);
  });
});

describe('invitación propietario (sin I/O)', () => {
  it('bloquea re-invitar si ya está invited (usar reenvío)', () => {
    const decision = resolveInviteAgainstExistingMembership({
      id: 'm1',
      status: 'invited',
      accepted_at: null,
    });
    assert.equal(decision.kind, 'block');
    const msg = inviteBlockMessageForMembership('invited', null);
    assert.match(msg, /Reenviar invitación/);
  });

  it('no duplica: invited pendiente → block; revoked cancelada → reinvite', () => {
    assert.equal(
      resolveInviteAgainstExistingMembership({
        id: 'a',
        status: 'invited',
        accepted_at: null,
      }).kind,
      'block'
    );
    assert.equal(
      resolveInviteAgainstExistingMembership({
        id: 'b',
        status: 'revoked',
        accepted_at: null,
      }).kind,
      'reinvite'
    );
    assert.equal(
      resolveInviteAgainstExistingMembership({
        id: 'c',
        status: 'active',
        accepted_at: '2026-01-01',
      }).kind,
      'block'
    );
  });
});

describe('conversión farmacia TEST legacy', () => {
  it('plan de conversión exige autorización y no activa reloj', () => {
    const plan = buildLegacyToCommercialPilotConversionPlan({
      pharmacyId: 'af477147-a1cf-4520-b4cf-ba65596d6f4a',
      pharmacyName: 'Farmacia Prueba Piloto',
      subscriptionId: 'sub-1',
      subscriptionStatus: 'trialing',
      trialEnd: '2026-11-20T14:55:10.037Z',
      membershipInvitedOwner: true,
      genericProductCount: 0,
    });
    assert.equal(plan.requiresAuthorization, true);
    assert.ok(
      plan.proposed.some((s) => /NO llamar ff_commercial_trial_activate/i.test(s))
    );
    assert.ok(plan.prechecks.some((s) => /autorización/i.test(s)));
    assert.ok(plan.rollback.length >= 2);
  });
});
