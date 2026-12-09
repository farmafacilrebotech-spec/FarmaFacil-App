import type { Metadata } from 'next';

import { BrandLogo } from '@/components/brand';
import { PublicOrderStatusClient } from '@/components/orders/public-order-status-client';
import { getOrderByAccessToken } from '@/lib/orders/order-access-token';
import { buildPublicOrderMetadata } from '@/lib/orders/public-order-metadata';

export const dynamic = 'force-dynamic';

/**
 * OG/Twitter dinámicos: nº de pedido si el token es válido.
 * Sin PII, productos ni importes. Deduplica RPC con la página vía cache().
 */
export async function generateMetadata({
  params,
}: {
  params: { token: string };
}): Promise<Metadata> {
  const token = decodeURIComponent(params.token ?? '').trim();
  const result = await getOrderByAccessToken(token);
  return buildPublicOrderMetadata({
    displayNumber: result.ok ? result.order.displayNumber : null,
  });
}

export default async function PublicOrderStatusPage({
  params,
}: {
  params: { token: string };
}) {
  const token = decodeURIComponent(params.token ?? '').trim();
  const result = await getOrderByAccessToken(token);

  return (
    // pt extra: la cinta STAGING (sticky, puede ocupar 2-3 líneas en móvil)
    // no debe solapar el logo; respeta también el safe-area en iOS.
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
              Seguimiento del pedido
            </p>
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-lg px-4 pt-4">

        {!result.ok ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-xl font-semibold text-[#0B0B0B]">
              Enlace no disponible
            </h1>
            <p className="mt-2 text-sm text-slate-600">{result.error}</p>
            <p className="mt-4 text-sm text-slate-500">
              Acércate al mostrador de tu farmacia si necesitas ayuda.
            </p>
          </div>
        ) : (
          <PublicOrderStatusClient token={token} initialOrder={result.order} />
        )}
      </div>
    </div>
  );
}
