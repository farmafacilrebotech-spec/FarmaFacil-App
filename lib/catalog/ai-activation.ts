import { estimateModelCost, readCatalogAdapterConfig } from './intelligence/adapter.ts';

export function auditCatalogAiActivation() {
  const config = readCatalogAdapterConfig();
  const textSample = estimateModelCost({ references: 31, promptTokens: 500, completionTokens: 180 });
  const visionSample = estimateModelCost({ references: 31, promptTokens: 1200, completionTokens: 220 });
  return {
    independentFromPharmacies: true,
    requiredVariables: [
      'OPENAI_CATALOG_API_KEY',
      'OPENAI_CATALOG_MODEL',
      'OPENAI_CATALOG_ENABLED',
      'OPENAI_CATALOG_MAX_BUDGET_EUR',
    ],
    optionalVariables: ['OPENAI_CATALOG_BASE_URL', 'OPENAI_CATALOG_TIMEOUT_MS'],
    keyPresent: config.keyPresent,
    callsAuthorized: config.callsAuthorized,
    model: config.model,
    budgetEur: config.budgetEur,
    pending: [
      !config.keyPresent ? 'Falta OPENAI_CATALOG_API_KEY en el entorno del Maestro.' : null,
      !config.callsAuthorized ? 'OPENAI_CATALOG_ENABLED no está en 1.' : null,
      config.budgetEur == null ? 'Falta OPENAI_CATALOG_MAX_BUDGET_EUR.' : null,
      'La interpretación visual requiere autorización expresa antes de enviar documentos comerciales.',
      'No usar OPENAI_API_KEY del asistente de farmacia.',
    ].filter(Boolean),
    estimatedCosts: {
      textDermmia31Eur: textSample.eur,
      visionDermmia31Eur: visionSample.eur,
      rates: 'gpt-6-luna: 0,10 USD / millón tokens de entrada, 0,01 USD caché, 0,125 USD escritura de caché y 0,50 USD / millón de salida, tarifa oficial consultada el 23/12/2026.',
    },
  };
}
