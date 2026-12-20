/**
 * Resolución única del permiso comercial «consulta al farmacéutico».
 * Fuente de verdad: entitlement assistant_ai (config.pharmacist_consult_enabled)
 * en contrato activo o piloto ai_personalized vigente.
 * La columna settings es espejo sincronizado.
 */

export type PharmacistConsultMode = 'demo' | 'contracted' | 'off' | string;

/**
 * True si el plan IA contratado o el piloto personalizado vigente
 * tienen el canal digital activado.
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
