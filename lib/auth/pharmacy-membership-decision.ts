const PHARMACY_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PharmacyMembershipDecision<P, M extends { pharmacyId: string }> =
  | { ok: true; profile: P; membership: M }
  | {
      ok: false;
      reason: 'unauthenticated' | 'forbidden' | 'error';
      message?: string;
    };

type Access<P, M extends { pharmacyId: string }> =
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }
  | { status: 'pharmacy'; profile: P; membership: M }
  | { status: 'multiple_pharmacies'; profile: P; memberships: readonly M[] }
  | { status: 'platform'; profile: P }
  | {
      status: 'platform_support' | 'invited' | 'customer' | 'forbidden';
    };

/**
 * Aislamiento de /f/:id. Una membresía activa solo abre su farmacia.
 * SuperAdmin entra en el panel, y en una farmacia solo si es miembro de esa.
 */
export function decidePharmacyMembership<P, M extends { pharmacyId: string }>(input: {
  pharmacyId: string;
  access: Access<P, M>;
  platformMemberships?: { memberships: readonly M[]; error?: string };
}): PharmacyMembershipDecision<P, M> {
  if (!input.pharmacyId || !PHARMACY_ID.test(input.pharmacyId)) {
    return { ok: false, reason: 'forbidden' };
  }

  const access = input.access;

  if (access.status === 'unauthenticated') {
    return { ok: false, reason: 'unauthenticated' };
  }

  if (access.status === 'error') {
    return { ok: false, reason: 'error', message: access.message };
  }

  if (access.status === 'pharmacy') {
    if (access.membership.pharmacyId !== input.pharmacyId) {
      return { ok: false, reason: 'forbidden' };
    }
    return { ok: true, profile: access.profile, membership: access.membership };
  }

  if (access.status === 'multiple_pharmacies') {
    const membership = access.memberships.find(
      (item) => item.pharmacyId === input.pharmacyId
    );
    if (!membership) {
      return { ok: false, reason: 'forbidden' };
    }
    return { ok: true, profile: access.profile, membership };
  }

  if (access.status === 'platform') {
    const listed = input.platformMemberships;
    if (!listed) {
      return { ok: false, reason: 'error', message: 'Membresías no cargadas.' };
    }
    if (listed.error) {
      return { ok: false, reason: 'error', message: listed.error };
    }
    const membership = listed.memberships.find(
      (item) => item.pharmacyId === input.pharmacyId
    );
    if (!membership) {
      return { ok: false, reason: 'forbidden' };
    }
    return { ok: true, profile: access.profile, membership };
  }

  return { ok: false, reason: 'forbidden' };
}
