/**
 * Estados comerciales del add-on kiosk (espejo de pharmacy_entitlements + ff_pharmacy_has_module).
 * Testeable sin BD.
 */

export type KioskEntitlementRecord = {
  status: 'active' | 'trial' | 'suspended' | 'cancelled' | null;
  source: 'plan' | 'addon' | 'comp' | 'internal' | null;
  endsAt: string | null;
};

export type KioskCommercialUiState =
  | 'not_contracted'
  | 'trial_active'
  | 'trial_expired'
  | 'active'
  | 'suspended'
  | 'cancelled';

export function resolveKioskCommercialUiState(
  entitlement: KioskEntitlementRecord | null,
  nowMs: number = Date.now()
): KioskCommercialUiState {
  if (!entitlement || entitlement.status == null) {
    return 'not_contracted';
  }

  const endsAtMs = entitlement.endsAt
    ? Date.parse(entitlement.endsAt)
    : Number.NaN;
  const endsInFuture =
    Number.isFinite(endsAtMs) && endsAtMs > nowMs;

  switch (entitlement.status) {
    case 'active':
      return 'active';
    case 'trial':
      return endsInFuture || entitlement.endsAt == null
        ? 'trial_active'
        : 'trial_expired';
    case 'suspended':
      return 'suspended';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'not_contracted';
  }
}

/** Puede generar códigos / operar runtime (alineado con ff_pharmacy_has_module). */
export function kioskModuleCurrentlyUsable(
  entitlement: KioskEntitlementRecord | null,
  nowMs: number = Date.now()
): boolean {
  const state = resolveKioskCommercialUiState(entitlement, nowMs);
  return state === 'active' || state === 'trial_active';
}

export function kioskCommercialUiCopy(state: KioskCommercialUiState): {
  title: string;
  description: string;
  tone: 'neutral' | 'ok' | 'warn' | 'danger';
} {
  switch (state) {
    case 'not_contracted':
      return {
        title: 'Pendiente de activación',
        description:
          'El kiosko todavía no está habilitado. Se activa con el piloto de aplicación y kiosko, o al contratarlo.',
        tone: 'neutral',
      };
    case 'trial_active':
      return {
        title: 'Kiosko habilitado en prueba',
        description:
          'El servicio está habilitado en prueba, no contratado. Puedes vincular dispositivos hasta el vencimiento.',
        tone: 'ok',
      };
    case 'trial_expired':
      return {
        title: 'Prueba de Kiosko vencida',
        description:
          'La prueba ha terminado. Los dispositivos vinculados quedan bloqueados hasta contratar el módulo.',
        tone: 'warn',
      };
    case 'active':
      return {
        title: 'Kiosko contratado',
        description:
          'Servicio contratado. Puedes generar códigos y gestionar dispositivos. No es una prueba.',
        tone: 'ok',
      };
    case 'suspended':
      return {
        title: 'Kiosko suspendido',
        description:
          'El módulo está suspendido. Los dispositivos vinculados no pueden usarse hasta reactivarlo.',
        tone: 'warn',
      };
    case 'cancelled':
      return {
        title: 'Kiosko cancelado',
        description:
          'El módulo está cancelado. Los dispositivos se conservan pero no pueden usarse.',
        tone: 'danger',
      };
  }
}
