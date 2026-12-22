import { cache } from 'react';
import { cookies } from 'next/headers';

import { resolvePlatformAccess } from '@/lib/auth/platform';
import { isolatedCatalogConfigured } from './isolated-env.ts';
import { stagingMasterCatalogConfigured } from './catalog-runtime.ts';
import { loadStaffSession, type StaffSession } from './isolated-db.ts';
import { ISOLATED_SESSION_COOKIE, openIsolatedSession } from './isolated-session.ts';

export type IsolatedAccess =
  | { status: 'unauthenticated' }
  | { status: 'forbidden'; email: string }
  | { status: 'authorized'; staff: StaffSession };

export const requireIsolatedSuperAdmin = cache(async (): Promise<IsolatedAccess> => {
  if (stagingMasterCatalogConfigured()) {
    const access = await resolvePlatformAccess();
    if (access.status === 'unauthenticated') return { status: 'unauthenticated' };
    if (access.status !== 'authorized' || access.platformScope !== 'superadmin') {
      const email =
        access.status === 'forbidden' || access.status === 'authorized'
          ? access.profile.email
          : access.status === 'error'
            ? access.email ?? ''
            : '';
      return { status: 'forbidden', email };
    }
    return {
      status: 'authorized',
      staff: {
        profile_id: access.profile.id,
        full_name: access.profile.fullName ?? access.profile.email,
        email: access.profile.email,
        is_superadmin: true,
      },
    };
  }

  if (!isolatedCatalogConfigured()) {
    return { status: 'unauthenticated' };
  }

  const token = cookies().get(ISOLATED_SESSION_COOKIE)?.value;
  const session = await openIsolatedSession(token);
  if (!session) return { status: 'unauthenticated' };
  const staff = await loadStaffSession(session.sub);
  if (!staff || staff.email.toLowerCase() !== session.email.toLowerCase()) {
    return { status: 'unauthenticated' };
  }
  if (!staff.is_superadmin) return { status: 'forbidden', email: staff.email };
  return { status: 'authorized', staff };
});
