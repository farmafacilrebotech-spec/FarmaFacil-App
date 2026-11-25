import { cache } from 'react';
import { cookies } from 'next/headers';

import { loadStaffSession, type StaffSession } from './isolated-db.ts';
import { ISOLATED_SESSION_COOKIE, openIsolatedSession } from './isolated-session.ts';

export type IsolatedAccess =
  | { status: 'unauthenticated' }
  | { status: 'forbidden'; email: string }
  | { status: 'authorized'; staff: StaffSession };

export const requireIsolatedSuperAdmin = cache(async (): Promise<IsolatedAccess> => {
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
