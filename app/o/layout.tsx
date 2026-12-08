import type { Metadata } from 'next';

import { buildPublicOrderMetadata } from '@/lib/orders/public-order-metadata';

/**
 * Layout /o: OG genérico de cliente (sin panel staff).
 * La página [token] lo sustituye con el nº de pedido si el token es válido.
 */
export const metadata: Metadata = buildPublicOrderMetadata({
  displayNumber: null,
});

export default function PublicOrderLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
