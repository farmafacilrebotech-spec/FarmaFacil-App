/**
 * Helpers de presentación del panel «Mi cuenta».
 * Sin I/O; apto para unit tests.
 */

export function customerGreetingName(input: {
  firstName?: string | null;
  fullName?: string | null;
}): string | null {
  const first = (input.firstName ?? '').trim();
  if (first) return first; // respeta compuestos («María José»)

  const full = (input.fullName ?? '').trim();
  if (!full) return null;
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0]!;
  // Nombre(+compuesto) sin el último token (apellido).
  return parts.slice(0, -1).join(' ');
}

/** @deprecated Preferir customerGreetingName / customerGreetingLabel. */
export function customerDisplayFirstName(input: {
  firstName?: string | null;
  fullName?: string | null;
  email?: string | null;
}): string {
  return customerGreetingName(input) ?? 'cliente';
}

export function customerGreetingLabel(input: {
  firstName?: string | null;
  fullName?: string | null;
}): string {
  const name = customerGreetingName(input);
  return name ? `Hola, ${name}` : '¡Hola!';
}

export function customerInitials(input: {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  email?: string | null;
}): string {
  const first = (input.firstName ?? '').trim();
  const last = (input.lastName ?? '').trim();
  if (first || last) {
    const firstParts = first.split(/\s+/).filter(Boolean);
    const a = firstParts[0]?.charAt(0) ?? '';
    const b =
      last.charAt(0) ||
      (firstParts.length > 1 ? firstParts[1]!.charAt(0) : firstParts[0]?.charAt(1) ?? '');
    return `${a}${b}`.toUpperCase();
  }
  const full = (input.fullName ?? '').trim();
  if (full) {
    const parts = full.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0]!.charAt(0)}${parts[1]!.charAt(0)}`.toUpperCase();
    }
    return full.slice(0, 2).toUpperCase();
  }
  const email = (input.email ?? '').trim();
  if (email) return email.slice(0, 2).toUpperCase();
  return 'FF';
}

export type HubOrderSnapshot = {
  id: string;
  displayNumber: string;
  pharmacyName: string | null;
  status: string;
  expressQuotePending?: boolean;
};

export function isActiveCustomerOrder(status: string): boolean {
  return (
    status === 'request_pending' ||
    status === 'pending_payment' ||
    status === 'preparing' ||
    status === 'ready'
  );
}

export function countActiveCustomerOrders(
  orders: Array<{ status: string }>
): number {
  return orders.filter((o) => isActiveCustomerOrder(o.status)).length;
}

export function collectHubOrderNotices(orders: HubOrderSnapshot[]): {
  ready: HubOrderSnapshot[];
  expressPending: HubOrderSnapshot[];
  activeCount: number;
} {
  const ready = orders.filter((o) => o.status === 'ready');
  const expressPending = orders.filter(
    (o) =>
      o.expressQuotePending === true &&
      (o.status === 'request_pending' ||
        o.status === 'pending_payment' ||
        o.status === 'preparing' ||
        o.status === 'ready')
  );
  return {
    ready,
    expressPending,
    activeCount: countActiveCustomerOrders(orders),
  };
}
