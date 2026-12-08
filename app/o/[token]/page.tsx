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
    <div className="min-h-screen bg-[#F7F9FA] px-4 pb-8 pt-[max(2rem,env(safe-area-inset-top))] sm:pt-10">
      <header className="relative z-0 mx-auto mb-6 flex w-full max-w-lg items-center justify-center pt-2 sm:justify-between">
        <BrandLogo size={48} />
      </header>

      {!result.ok ? (
        <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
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
  );
}
