import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  describePharmacyHours,
  parsePharmacySchedule,
} from './pharmacy-hours.ts';

describe('parsePharmacySchedule', () => {
  it('lee el horario público compacto de Integral', () => {
    const parsed = parsePharmacySchedule('L-V 9:00 - 21:00 y S 9:00 - 14:00');
    assert.ok(parsed);
    assert.equal(parsed?.get(1)?.[0]?.startMin, 9 * 60);
    assert.equal(parsed?.get(5)?.[0]?.endMin, 21 * 60);
    assert.equal(parsed?.get(6)?.[0]?.endMin, 14 * 60);
    assert.deepEqual(parsed?.get(0), []);
  });

  it('lee el horario largo con domingo cerrado', () => {
    const parsed = parsePharmacySchedule(
      'Lunes a viernes 09:00–14:00 y 16:30–20:30; Sábado 09:00–14:00; Domingo Cerrado'
    );
    assert.ok(parsed);
    assert.equal(parsed?.get(1)?.length, 2);
    assert.equal(parsed?.get(6)?.[0]?.startMin, 9 * 60);
    assert.deepEqual(parsed?.get(0), []);
  });
});

describe('describePharmacyHours', () => {
  it('domingo por la tarde está cerrado y abre el lunes', () => {
    const sundayEvening = new Date('2026-12-20T21:30:00+01:00');
    const info = describePharmacyHours({
      schedule: 'L-V 9:00 - 21:00 y S 9:00 - 14:00',
      timezone: 'Europe/Madrid',
      now: sundayEvening,
    });
    assert.equal(info.openNow, false);
    assert.match(info.statusLabel, /cerrada/i);
    assert.match(info.nextOpeningLabel ?? '', /mañana a las 09:00/);
    assert.match(info.consultHint, /fuera de horario/i);
  });

  it('lunes a media mañana está abierta', () => {
    const mondayMorning = new Date('2026-12-21T10:15:00+01:00');
    const info = describePharmacyHours({
      schedule: 'L-V 9:00 - 21:00 y S 9:00 - 14:00',
      timezone: 'Europe/Madrid',
      now: mondayMorning,
    });
    assert.equal(info.openNow, true);
    assert.match(info.statusLabel, /abierta/i);
  });
});
