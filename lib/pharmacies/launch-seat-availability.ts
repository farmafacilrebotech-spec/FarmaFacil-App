export type LaunchSeatOccupancy = {
  confirmedAt?: string | null;
  commitmentKind?: string | null;
};

/**
 * Disponibles = total − plazas activas.
 * Una plaza activa es reservada o confirmada, nunca las dos.
 * Liberadas y caducadas no ocupan hueco: no se pasan aquí.
 * No usa el contador desnormalizado: un borrado directo de la fila
 * lo dejaría por encima de las reservas reales.
 */
export function countLaunchSeatAvailability(input: {
  maxSlots: number;
  activeSeats: ReadonlyArray<LaunchSeatOccupancy>;
}): {
  maxSlots: number;
  reservedCount: number;
  confirmedCount: number;
  usedSlots: number;
  remaining: number;
} {
  const maxSlots = Math.max(0, input.maxSlots);
  let reservedCount = 0;
  let confirmedCount = 0;
  for (const seat of input.activeSeats) {
    if (seat.confirmedAt || seat.commitmentKind) confirmedCount += 1;
    else reservedCount += 1;
  }
  const usedSlots = reservedCount + confirmedCount;
  return {
    maxSlots,
    reservedCount,
    confirmedCount,
    usedSlots,
    remaining: Math.max(maxSlots - usedSlots, 0),
  };
}

export type LaunchSeatReserveDecision = {
  outcome: 'idempotent' | 'reserved' | 'exhausted';
  maxSlots: number;
  activeSlots: number;
  remaining: number;
};

/**
 * Decisión de una reserva nueva. Mismo criterio que
 * ff_launch_2027_locked_capacity_v1: ocupadas = filas activas, tope = max_slots.
 * pharmacyAlreadyActive solo si esa fila ya está en activeSeats.
 * Quien reserva tiene que haber leído activeSeats con el contador de cohorte bloqueado,
 * así dos reservas a la vez no ven las dos el último hueco.
 */
export function decideLaunchSeatReservation(input: {
  maxSlots: number;
  activeSeats: ReadonlyArray<LaunchSeatOccupancy>;
  pharmacyAlreadyActive: boolean;
}): LaunchSeatReserveDecision {
  const count = countLaunchSeatAvailability({
    maxSlots: input.maxSlots,
    activeSeats: input.activeSeats,
  });
  if (input.pharmacyAlreadyActive) {
    return {
      outcome: 'idempotent',
      maxSlots: count.maxSlots,
      activeSlots: count.usedSlots,
      remaining: count.remaining,
    };
  }
  if (count.usedSlots >= count.maxSlots) {
    return {
      outcome: 'exhausted',
      maxSlots: count.maxSlots,
      activeSlots: count.usedSlots,
      remaining: count.remaining,
    };
  }
  return {
    outcome: 'reserved',
    maxSlots: count.maxSlots,
    activeSlots: count.usedSlots + 1,
    remaining: count.remaining - 1,
  };
}
