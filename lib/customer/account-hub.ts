/**
 * Helpers de presentación del panel «Mi cuenta».
 * Sin I/O; apto para unit tests.
 */

export function customerDisplayFirstName(input: {
  firstName?: string | null;
  fullName?: string | null;
  email?: string | null;
}): string {
  const first = (input.firstName ?? '').trim();
  if (first) return first;
  const full = (input.fullName ?? '').trim();
  if (full) return full.split(/\s+/)[0] ?? full;
  const email = (input.email ?? '').trim();
  if (email.includes('@')) return email.split('@')[0] ?? 'cliente';
  return 'cliente';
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
    return `${first.charAt(0)}${last.charAt(0) || first.charAt(1) || ''}`.toUpperCase();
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
  const expressPending = orders.filter((o) => o.expressQuotePending === true);
  return {
    ready,
    expressPending,
    activeCount: countActiveCustomerOrders(orders),
  };
}
