/** Etiquetas humanas para códigos técnicos del dashboard (FAR-07). */

export function dashboardOrderStatusLabel(status: string): string {
  switch (status) {
    case 'request_pending':
      return 'Pendientes de confirmar';
    case 'pending_payment':
      return 'Pago pendiente';
    case 'preparing':
      return 'En preparación';
    case 'ready':
      return 'Listo para recoger';
    case 'delivered':
      return 'Entregado';
    case 'cancelled':
      return 'Cancelado';
    default:
      return status;
  }
}

export function dashboardOrderSourceLabel(source: string | null): string | null {
  if (!source) return null;
  switch (source) {
    case 'public_qr':
      return 'Área cliente / QR';
    case 'kiosk':
      return 'Kiosko';
    case 'online':
      return 'Online';
    case 'counter':
      return 'Mostrador';
    case 'other':
      return 'Otro';
    default:
      return source;
  }
}
