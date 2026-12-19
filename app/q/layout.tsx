import type { Metadata } from 'next';

import { buildPublicQuoteMetadata } from '@/lib/orders/public-quote-metadata';

/**
 * Layout mínimo para /q/[token] (R4).
 * OG base inválido/genérico: la página [token] lo sustituye con generateMetadata.
 * Impide heredar «Panel de gestión» del layout raíz si falta override.
 */
export const metadata: Metadata = buildPublicQuoteMetadata({ ok: false });

export default function PublicQuoteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
