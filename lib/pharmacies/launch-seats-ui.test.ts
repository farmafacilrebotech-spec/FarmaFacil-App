/**
 * node --experimental-strip-types --test lib/pharmacies/launch-seats-ui.test.ts
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readFileSync } from 'node:fs';

import {
  countLaunchSeatAvailability,
  decideLaunchSeatReservation,
} from './launch-seat-availability.ts';

const reserved = { confirmedAt: null, commitmentKind: null };
const confirmed = {
  confirmedAt: '2026-12-16T21:17:01.000Z',
  commitmentKind: 'manual',
};

describe('recuento de plazas lanzamiento 2027', () => {
  it('una reservada de 20 deja 19 disponibles', () => {
    const count = countLaunchSeatAvailability({
      maxSlots: 20,
      activeSeats: [reserved],
    });
    assert.deepEqual(count, {
      maxSlots: 20,
      reservedCount: 1,
      confirmedCount: 0,
      usedSlots: 1,
      remaining: 19,
    });
  });

  it('confirmar mueve la misma plaza y no resta otro hueco', () => {
    const before = countLaunchSeatAvailability({
      maxSlots: 20,
      activeSeats: [reserved],
    });
    const after = countLaunchSeatAvailability({
      maxSlots: 20,
      activeSeats: [confirmed],
    });
    assert.equal(before.remaining, 19);
    assert.equal(after.reservedCount, 0);
    assert.equal(after.confirmedCount, 1);
    assert.equal(after.usedSlots, 1);
    assert.equal(after.remaining, before.remaining);
  });

  it('liberar devuelve el hueco y no cuenta la plaza dos veces', () => {
    const held = countLaunchSeatAvailability({
      maxSlots: 20,
      activeSeats: [confirmed],
    });
    const released = countLaunchSeatAvailability({
      maxSlots: 20,
      activeSeats: [],
    });
    assert.equal(held.usedSlots, 1);
    assert.equal(released.usedSlots, 0);
    assert.equal(released.remaining, 20);
  });

  it('compromiso y confirmación de la misma fila ocupan una sola plaza', () => {
    const count = countLaunchSeatAvailability({
      maxSlots: 20,
      activeSeats: [confirmed],
    });
    assert.equal(count.reservedCount + count.confirmedCount, 1);
  });

  it('repetir la reserva de la misma farmacia no consume otro hueco', () => {
    const decision = decideLaunchSeatReservation({
      maxSlots: 20,
      activeSeats: [reserved],
      pharmacyAlreadyActive: true,
    });
    assert.equal(decision.outcome, 'idempotent');
    assert.equal(decision.activeSlots, 1);
    assert.equal(decision.remaining, 19);
  });

  it('el tope rechaza la plaza 21 y acepta la 20', () => {
    const nineteen = Array.from({ length: 19 }, () => reserved);
    const last = decideLaunchSeatReservation({
      maxSlots: 20,
      activeSeats: nineteen,
      pharmacyAlreadyActive: false,
    });
    assert.equal(last.outcome, 'reserved');
    assert.equal(last.activeSlots, 20);
    assert.equal(last.remaining, 0);

    const full = decideLaunchSeatReservation({
      maxSlots: 20,
      activeSeats: Array.from({ length: 20 }, () => reserved),
      pharmacyAlreadyActive: false,
    });
    assert.equal(full.outcome, 'exhausted');
    assert.equal(full.remaining, 0);
  });

  it('dos reservas simultáneas sobre el último hueco: solo entra quien lo observa libre', () => {
    const nineteen = Array.from({ length: 19 }, () => reserved);
    const first = decideLaunchSeatReservation({
      maxSlots: 20,
      activeSeats: nineteen,
      pharmacyAlreadyActive: false,
    });
    const second = decideLaunchSeatReservation({
      maxSlots: 20,
      activeSeats: [...nineteen, reserved],
      pharmacyAlreadyActive: false,
    });
    assert.equal(first.outcome, 'reserved');
    assert.equal(second.outcome, 'exhausted');
    assert.equal(first.activeSlots, 20);
    assert.equal(second.activeSlots, 20);
  });
});

describe('migración 146', () => {
  it('la reserva bloquea la cohorte y cuenta activas, sin sumar el contador a ciegas', () => {
    const sql = readFileSync(
      new URL(
        '../../supabase/migrations/146_launch_seat_capacity_coherent_v1.sql',
        import.meta.url
      ),
      'utf8'
    );
    assert.match(sql, /ff_launch_2027_locked_capacity_v1/);
    assert.match(sql, /FOR UPDATE/);
    assert.match(sql, /status = 'active'/);
    assert.equal(sql.includes('used_slots = used_slots + 1'), false);
    assert.equal(sql.includes('used_slots - 1'), false);
  });
});
