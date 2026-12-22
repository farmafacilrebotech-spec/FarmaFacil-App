import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HEFAME_SIMULATION_BASELINE,
  hefameConfirmBlocked,
} from './hefame-simulation.ts';

test('Hefame simulation keeps the historical catalog blocked', () => {
  assert.equal(HEFAME_SIMULATION_BASELINE.rows, 8050);
  assert.equal(HEFAME_SIMULATION_BASELINE.incorporated, false);
  assert.equal(HEFAME_SIMULATION_BASELINE.reuseRights, 'unreviewed');
  assert.equal(
    HEFAME_SIMULATION_BASELINE.exactMatches + HEFAME_SIMULATION_BASELINE.doubtfulMatches,
    HEFAME_SIMULATION_BASELINE.existingAccessories
  );
  assert.equal(hefameConfirmBlocked('Hefame – CRFARMA', 'unreviewed'), true);
  assert.equal(hefameConfirmBlocked('Laboratorio autorizado', 'commercial_cleared'), false);
});
