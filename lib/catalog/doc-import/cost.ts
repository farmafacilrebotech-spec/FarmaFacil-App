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
  rightsReviewed: boolean;
  estimateAccepted: boolean;
  maxEur: number | null;
  estimatedEur: number;
}) {
  const config = readCatalogAdapterConfig();
  if (!input.estimateAccepted) {
    return { allowed: false, reason: 'Hay que aceptar la estimación antes de usar IA.' };
  }
  if (input.maxEur != null && input.estimatedEur > input.maxEur) {
    return { allowed: false, reason: 'La estimación supera el límite máximo indicado.' };
  }
  if (!input.fictitious && !input.rightsReviewed) {
    return { allowed: false, reason: 'No se envían documentos reales a proveedores externos hasta comprobar autorización y condiciones.' };
  }
  if (!config.keyPresent || !config.callsAuthorized) {
    return { allowed: false, reason: 'La IA del Maestro no está autorizada en este entorno. El análisis convencional puede continuar.' };
  }
  return { allowed: true, reason: null as string | null };
}
