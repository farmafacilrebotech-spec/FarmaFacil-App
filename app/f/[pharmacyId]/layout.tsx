import { redirect } from 'next/navigation';

import {
  redirectPathAfterLostPharmacyAccess,
  requireActivePharmacyMembership,
} from '@/lib/auth/access';
import { loadPharmacyCommercialGate } from '@/lib/pharmacies/commercial-access';
import { loadPharmacyTenantContext } from '@/lib/pharmacies/tenant';
import { PharmacyAccessSuspended } from '@/components/pharmacy-tenant/pharmacy-access-suspended';
import { PharmacyPilotPreparation } from '@/components/pharmacy-tenant/pharmacy-pilot-preparation';
import { PharmacyRegisteredWelcome } from '@/components/pharmacy-tenant/pharmacy-registered-welcome';
import { PharmacyTenantShell } from '@/components/pharmacy-tenant/pharmacy-tenant-shell';

export const dynamic = 'force-dynamic';

/**
 * Layout tenant: aislado del panel SuperAdmin ((app)).
 * 1) Membership active (cualquier rol) para esta farmacia
 * 2) Resolución comercial (piloto + suscripción):
 *    - preparation → pantalla de preparación (sin shell operativo)
 *    - blocked → pantalla informativa
 *    - operational → contexto + shell
 */
export default async function PharmacyTenantLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { pharmacyId: string };
}) {
  // Membership primero (autorización). Commercial + tenant en paralelo:
  // requireActivePharmacyMembership está cache() → tenant no repite RTT de auth.
  const membership = await requireActivePharmacyMembership(params.pharmacyId);

  if (!membership.ok) {
    if (membership.reason === 'unauthenticated') {
      redirect('/login');
    }
    // Perdió acceso a esta farmacia → otra active o selector (validado en servidor).
    redirect(await redirectPathAfterLostPharmacyAccess(params.pharmacyId));
  }

  const [commercial, result] = await Promise.all([
    loadPharmacyCommercialGate(params.pharmacyId),
    loadPharmacyTenantContext(params.pharmacyId),
  ]);

  if (!commercial.ok) {
    redirect('/access-denied');
  }

  if (commercial.gate.accessMode === 'preparation') {
    return (
      <PharmacyPilotPreparation
        gate={commercial.gate}
        userEmail={membership.profile.email}
      />
    );
  }

  if (!commercial.gate.operable) {
    if (commercial.gate.reason === 'registered_pending_commercial') {
      return (
        <PharmacyRegisteredWelcome
          gate={commercial.gate}
          userEmail={membership.profile.email}
        />
      );
    }
    return (
      <PharmacyAccessSuspended
        gate={commercial.gate}
        userEmail={membership.profile.email}
      />
    );
  }

  if (!result.ok) {
    if (result.reason === 'unauthenticated') {
      redirect('/login');
    }
    redirect('/access-denied');
  }

  return (
    <PharmacyTenantShell context={result.context}>{children}</PharmacyTenantShell>
  );
}
