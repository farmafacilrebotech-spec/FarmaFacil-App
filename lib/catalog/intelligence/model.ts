/**
 * El cliente del asistente de quiosco no se reutiliza: está ligado al plan
 * de la farmacia y a conversaciones de atención al cliente. Reutilizarlo
 * enviaría texto de catálogo por ese canal y condicionaría el maestro al
 * plan contratado. Esta fase no conecta ningún proveedor externo.
 */
export type ExternalCatalogRequest = {
  authorized: boolean;
  budgetCents: number | null;
  sourceName: string | null;
};

export function externalCatalogDecision(input: ExternalCatalogRequest): { allowed: false; reason: string } {
  if (input.sourceName && input.sourceName.toLowerCase().includes('hefame')) {
    return { allowed: false, reason: 'El catálogo Hefame no se envía a un servicio externo.' };
  }
  if (!input.authorized) {
    return { allowed: false, reason: 'El proveedor externo no está autorizado.' };
  }
  if (input.budgetCents == null || input.budgetCents <= 0) {
    return { allowed: false, reason: 'Falta un presupuesto máximo explícito.' };
  }
  return {
    allowed: false,
    reason: 'El proveedor externo no está conectado. El asistente de farmacia no se usa para el maestro.',
  };
}

export const SIMULATED_MODEL_NAME = 'simulated-catalog-v1';
