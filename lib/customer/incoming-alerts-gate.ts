/**
 * Los avisos de pedidos y consultas son personales.
 * El catálogo público no debe montar el host: su refresco llama a
 * requireCustomerForPublicId, y esa función redirige al invitado a entrar.
 */
export function shouldMountCustomerIncomingAlerts(input: {
  publicId?: string | null;
  hasCustomerProfile: boolean;
}): boolean {
  return Boolean(input.publicId?.trim()) && input.hasCustomerProfile;
}
