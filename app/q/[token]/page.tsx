import type { Metadata } from 'next';

import { BrandLogo } from '@/components/brand';
import { PublicQuoteClient } from '@/components/orders/public-quote-client';
import { getPublicQrQuoteByToken } from '@/lib/orders/public-quote';
import { buildPublicQuoteMetadata } from '@/lib/orders/public-quote-metadata';
import { computeQuoteSessionKey } from '@/lib/orders/quote-token-cookie';

export const dynamic = 'force-dynamic';

/**
 * OG propio de cliente: no heredar «Panel de gestión» del layout raíz.
 * Variantes A/B/C/D según requires_decision y estado; sin PII.
 */
export async function generateMetadata({
  params,
}: {
  params: { token: string };
}): Promise<Metadata> {
  const token = decodeURIComponent(params.token ?? '').trim();
  const quote = await getPublicQrQuoteByToken(token);
  if (!quote.ok) {
    return buildPublicQuoteMetadata({ ok: false });
  }
  return buildPublicQuoteMetadata({
    ok: true,
    displayNumber: quote.displayNumber,
    quoteState: quote.quoteState,
    canDecide: quote.canDecide,
    requiresDecision: quote.requiresDecision,
  });
}

/**
 * Pantalla pública de presupuesto (R4).
 * sessionKey en RSC; cookie httpOnly vía Server Action (no set en RSC).
 * El token no se pasa como prop al cliente (solo URL).
 */
export default async function PublicQuotePage({
  params,
}: {
  params: { token: string };
}) {
  const token = decodeURIComponent(params.token ?? '').trim();
  const quote = await getPublicQrQuoteByToken(token);
  const sessionKey = quote.ok ? computeQuoteSessionKey(token) : null;

  return (
    <div className="min-h-screen bg-[#F7FAFA] px-4 py-8">
      <div className="mx-auto mb-6 flex w-full max-w-lg items-center justify-between">
        <BrandLogo size={48} />
      </div>

      {!quote.ok || !sessionKey ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-foreground">
            Enlace no disponible
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {quote.ok
              ? 'No se ha podido preparar la sesión del enlace.'
              : quote.error}
          </p>
        </div>
      ) : (
        <PublicQuoteClient initial={quote} sessionKey={sessionKey} />
      )}
    </div>
  );
}
