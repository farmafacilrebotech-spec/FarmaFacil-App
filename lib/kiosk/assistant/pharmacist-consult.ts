/**
 * Resolución única del permiso comercial «consulta al farmacéutico».
 * Fuente de verdad: entitlement assistant_ai (config.pharmacist_consult_enabled)
 * en modalidad contracted. La columna settings es espejo sincronizado por SA.
 */

export type PharmacistConsultMode = 'demo' | 'contracted' | 'off' | string;

/**
 * True solo si el módulo está contratado y SuperAdmin activó el canal digital.
 * No usar la columna pharmacy_assistant_settings como gate comercial.
 */
export function resolvePharmacistConsultEnabled(input: {
  mode: PharmacistConsultMode;
  entitlementFlag?: boolean | null;
}): boolean {
  return (
    (input.mode === 'contracted' || input.mode === 'trial_personalized') &&
    input.entitlementFlag === true
  );
}
