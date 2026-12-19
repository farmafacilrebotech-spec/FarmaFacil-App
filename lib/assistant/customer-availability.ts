export type CustomerAssistantAvailabilityCode =
  | 'feature_disabled'
  | 'module_disabled'
  | 'trial_expired'
  | 'limit_exceeded'
  | 'rpc_missing'
  | 'rpc_error'
  | 'entrypoint_invalid'
  | 'temporary_unavailable'
  | 'config_missing';

export function customerAssistantAvailabilityMessage(
  code: CustomerAssistantAvailabilityCode | string
): string {
  switch (code) {
    case 'feature_disabled':
      return 'El canal web del asistente no está activado en este entorno. Puedes consultar el catálogo o contactar con la farmacia.';
    case 'temporary_unavailable':
    case 'rpc_missing':
      return 'El asistente digital no está disponible en este momento. Puedes consultar el catálogo o contactar con la farmacia.';
    case 'module_disabled':
      return 'Esta farmacia no tiene el asistente digital activado. Puedes consultar el catálogo o contactar con la farmacia.';
    case 'trial_expired':
      return 'La prueba del asistente de esta farmacia ha finalizado. Puedes consultar el catálogo o contactar con la farmacia.';
    case 'limit_exceeded':
      return 'El asistente de esta farmacia ha alcanzado el límite de uso de este periodo. Puedes consultar el catálogo o contactar con la farmacia.';
    case 'config_missing':
      return 'El asistente no puede consultar el modelo en este momento. No se ha generado una respuesta automática de sustitución.';
    case 'entrypoint_invalid':
      return 'Este código de farmacia no está disponible.';
    default:
      return 'No se ha podido abrir el asistente. Inténtalo de nuevo en unos minutos.';
  }
}
