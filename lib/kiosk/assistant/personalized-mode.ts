/**
 * Demo genérica vs prueba personalizada vs contratado.
 * La prueba personalizada usa las funciones reales del plan sin ser contratación.
 */
export type AssistantPersonalizationMode =
  | 'demo'
  | 'trial_personalized'
  | 'contracted'
  | string;

export function isPersonalizedAssistantMode(
  mode: AssistantPersonalizationMode | null | undefined
): boolean {
  return mode === 'contracted' || mode === 'trial_personalized';
}

export function parseAssistantRuntimeMode(
  raw: unknown
): 'demo' | 'trial_personalized' | 'contracted' {
  if (raw === 'contracted' || raw === 'trial_personalized') return raw;
  return 'demo';
}
