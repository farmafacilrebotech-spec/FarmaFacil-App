import Link from 'next/link';

import { BrandLogo } from '@/components/brand';
import { CustomerAssistantSheet } from '@/components/customer/customer-assistant-sheet';
import { CustomerPwaRegister } from '@/components/customer/customer-pwa-register';
import { SavePharmacyButton } from '@/components/customer/save-pharmacy-button';
import { PharmacyPublicIdentity } from '@/components/kiosk/pharmacy-public-identity';
import {
  isAssistantVoiceDictationEnabled,
  isCustomerAssistantWebEnabled,
} from '@/lib/assistant/channels';
import { getCustomerProfile } from '@/lib/customer/queries';
import { isPharmacySaved } from '@/lib/customer/saved-pharmacies';
import { resolvePublicEntrypoint } from '@/lib/kiosk/resolve-public-entrypoint';

export const dynamic = 'force-dynamic';

/**
 * Destino público del QR de farmacia.
 * NO autentica al visitante. NO crea relación farmacia↔cliente por sí solo.
 * El catálogo es usable sin cuenta; «Mi cuenta» es opcional y global FarmaFácil.
 * Guardar en Mis farmacias requiere acción explícita del cliente.
 */
export default async function PublicPharmacyEntrypointPage({
  params,
}: {
  params: { publicId: string };
}) {
  const resolved = await resolvePublicEntrypoint(params.publicId);
  const customer = await getCustomerProfile();
  const saved = customer.ok
    ? await isPharmacySaved(params.publicId)
    : false;

  if (!resolved.ok) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
        <BrandLogo size={80} />
        <div className="mt-8 max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-soft-lg">
          <h1 className="text-xl font-semibold text-foreground">
            Código no disponible
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {resolved.reason === 'inactive'
              ? 'Este código QR está desactivado o ha caducado.'
              : resolved.reason === 'error'
                ? 'No se ha podido verificar este código en este momento. Inténtalo de nuevo en unos minutos.'
                : 'No hemos encontrado una farmacia asociada a este código.'}
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex text-sm font-medium text-primary hover:underline"
          >
            Ir al acceso de FarmaFácil
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#2EC4C7] px-4">
      <CustomerPwaRegister />
      <div className="mt-2">
        <BrandLogo size={72} />
      </div>
      <div className="mt-6 w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-xl">
        <PharmacyPublicIdentity
          pharmacyName={resolved.pharmacyName}
          logoUrl={resolved.logoUrl}
          size="lg"
          showFarmaFacilMark={false}
        />
        <p className="mt-4 text-sm leading-relaxed text-slate-600">
          Has escaneado el código oficial de esta farmacia. Puedes consultar el
          catálogo y enviar una solicitud de productos sin registrarte ni crear
          una cuenta.
        </p>
        <p className="mt-3 text-xs text-slate-500">
          Precio y disponibilidad a confirmar por tu farmacia.
        </p>
        <Link
          href={`/e/${params.publicId}/catalogo`}
          className="mt-8 inline-flex w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-6 py-4 text-base font-semibold text-slate-800"
        >
          Ver catálogo y solicitar
        </Link>
        <div className="mt-3 text-left">
          <SavePharmacyButton
            publicId={params.publicId}
            pharmacyName={resolved.pharmacyName}
            initiallySaved={saved}
            isAuthenticated={customer.ok}
          />
        </div>
        <Link
          href={`/e/${params.publicId}/cuenta`}
          className="mt-3 inline-flex w-full items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-800"
        >
          Mi cuenta
        </Link>
        <Link
          href="/cuenta/mis-farmacias"
          className="mt-2 inline-flex w-full items-center justify-center text-sm font-medium text-slate-600 hover:underline"
        >
          Mis farmacias
        </Link>
        <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          Si eres profesional de la farmacia, usa el acceso de empleados para
          gestionar pedidos y el panel.
        </div>
        <Link
          href="/login"
          className="mt-6 inline-flex w-full items-center justify-center rounded-2xl bg-[#2EC4C7] px-6 py-4 text-base font-semibold text-white"
        >
          Acceso profesionales
        </Link>
      </div>
      {isCustomerAssistantWebEnabled() ? (
        <CustomerAssistantSheet
          publicId={params.publicId}
          voiceEnabled={isAssistantVoiceDictationEnabled()}
        />
      ) : null}
    </div>
  );
}
