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
    <div className="min-h-screen bg-[#F7F9FA] pb-8">
      <header
        className="relative overflow-hidden bg-[#0B0B0B] text-white"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 10% -10%, rgba(26,187,179,0.35), transparent 55%), radial-gradient(ellipse 50% 40% at 95% 20%, rgba(197,204,211,0.18), transparent 50%)',
          }}
        />
        <div className="relative mx-auto flex w-full max-w-lg items-center gap-3 px-4 pb-3.5 pt-2">
          <BrandLogo size={40} showTagline={false} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#C5CCD3]/80">
              FarmaFácil
            </p>
            <p className="truncate text-sm font-semibold leading-tight">
              Presupuesto
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-lg px-4 pt-4">
        {!quote.ok || !sessionKey ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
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
    </div>
  );
}
