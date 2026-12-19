import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';

import {
  kioskAssetLinkedToActiveDevice,
  kioskAssetNeedsReassociation,
} from './reassociate.ts';

describe('reasociación de KSK', () => {
  it('pide reasociar si el KSK sigue en el dispositivo revocado', () => {
    assert.equal(
      kioskAssetNeedsReassociation({
        assetAssignedToPharmacy: true,
        pairedDeviceId: 'revoked-device',
        activeDeviceId: 'active-device',
      }),
      true
    );
    assert.equal(
      kioskAssetLinkedToActiveDevice({
        assetAssignedToPharmacy: true,
        pairedDeviceId: 'revoked-device',
        activeDeviceId: 'active-device',
      }),
      false
    );
  });

  it('no pide reasociar si el dispositivo activo ya tiene el KSK', () => {
    assert.equal(
      kioskAssetNeedsReassociation({
        assetAssignedToPharmacy: true,
        pairedDeviceId: 'active-device',
        activeDeviceId: 'active-device',
      }),
      false
    );
    assert.equal(
      kioskAssetLinkedToActiveDevice({
        assetAssignedToPharmacy: true,
        pairedDeviceId: 'active-device',
        activeDeviceId: 'active-device',
      }),
      true
    );
  });

  it('la migración cierra la cesión anterior y no reescribe su dispositivo', () => {
    const sql = readFileSync(
      new URL('../../supabase/migrations/152_kiosk_reassociate_device_v1.sql', import.meta.url),
      'utf8'
    );
    assert.match(sql, /end_reason = 'device_replaced'/);
    assert.match(sql, /INSERT INTO public\.kiosk_asset_assignments/);
    assert.doesNotMatch(
      sql,
      /SET pharmacy_device_id = p_device_id,\s*assignment_kind = p_assignment_kind/
    );
    assert.match(sql, /kiosk_inventory\.reassociate_device/);
    assert.match(sql, /v_expires := v_open\.expires_at/);
  });
});
