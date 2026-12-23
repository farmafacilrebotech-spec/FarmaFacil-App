import { estimateModelCost, readCatalogAdapterConfig } from '../intelligence/adapter.ts';

export function estimateDocumentaryCost(input: {
  pages: number;
  presentations: number;
  scanned: boolean;
  allowAi: boolean;
}) {
  const conventional = {
    pages: input.pages,
    presentations: input.presentations,
    ocrPages: input.scanned ? input.pages : 0,
    aiEur: 0,
  };
  if (!input.allowAi) {
    return { ...conventional, estimatedEur: 0, ceilingEur: 0, model: null as string | null };
  }
  const estimate = estimateModelCost({
    references: Math.max(1, input.presentations),
    promptTokens: input.scanned ? 900 : 500,
    completionTokens: 180,
  });
  return {
    ...conventional,
    estimatedEur: estimate.eur,
    ceilingEur: estimate.ceilingEur,
    model: estimate.model,
  };
}

export function catalogAiGate(input: {
  fictitious: boolean;
  rightsReviewed?: boolean;
  aiAuthorized?: boolean;
  treatmentAllowed?: boolean;
  estimateAccepted: boolean;
  maxEur: number | null;
  estimatedEur: number;
  spentEur?: number;
}) {
  const config = readCatalogAdapterConfig();
  if (input.treatmentAllowed === false) {
    return { allowed: false, reason: 'El tratamiento de este catálogo está denegado. No se envía a servicios externos.' };
  }
  if (!input.estimateAccepted) {
    return { allowed: false, reason: 'Hay que aceptar la estimación antes de usar IA.' };
  }
  if (input.maxEur != null && input.estimatedEur > input.maxEur) {
    return { allowed: false, reason: 'La estimación supera el límite máximo indicado.' };
  }
  const spent = input.spentEur ?? 0;
  if (config.budgetEur != null && spent + input.estimatedEur > config.budgetEur) {
    return { allowed: false, reason: 'El presupuesto acumulado del Maestro no permite esta llamada.' };
  }
  if (input.maxEur != null && spent + input.estimatedEur > input.maxEur) {
    return { allowed: false, reason: 'El límite de esta prueba no permite esta llamada.' };
  }
  if (!input.aiAuthorized) {
    return {
      allowed: false,
      reason: input.fictitious
        ? 'Marca la autorización de procesamiento con IA antes de enviar este catálogo.'
        : 'No se envían documentos reales a servicios externos hasta autorización expresa.',
    };
  }
  if (!config.keyPresent || !config.callsAuthorized) {
    return { allowed: false, reason: 'La IA del Maestro no está configurada en este entorno. El análisis convencional puede continuar.' };
  }
  if (config.budgetEur == null) {
    return { allowed: false, reason: 'Falta OPENAI_CATALOG_MAX_BUDGET_EUR.' };
  }
  if (config.budgetEur > 2) {
    return { allowed: false, reason: 'El presupuesto supera el máximo autorizado de 2 euros.' };
  }
  if (input.maxEur != null && input.maxEur > 2) {
    return { allowed: false, reason: 'El límite de esta importación supera el máximo autorizado de 2 euros.' };
  }
  return { allowed: true, reason: null as string | null };
}
