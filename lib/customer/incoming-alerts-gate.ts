/**
 * Los avisos de pedidos y consultas son personales y globales.
 * Sin perfil no se montan: el catálogo público no debe consultar
 * pedidos ni consultas de un invitado.
 */
export function shouldMountCustomerIncomingAlerts(input: {
  publicId?: string | null;
  hasCustomerProfile: boolean;
}): boolean {
  return input.hasCustomerProfile;
}
