'use server';

import { cookies } from 'next/headers';

import { lookupStaff } from '@/lib/catalog/isolated-db';
import { isolatedCatalogConfigured } from '@/lib/catalog/isolated-env';
import {
  ISOLATED_SESSION_COOKIE,
  sealIsolatedSession,
} from '@/lib/catalog/isolated-session';
import { verifyStaffPassword } from '@/lib/catalog/staff-password';

export async function isolatedLoginAction(
  email: string,
  password: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isolatedCatalogConfigured()) {
    return { ok: false, error: 'El acceso local no está disponible.' };
  }
  const account = await lookupStaff(email.trim());
  if (!account || !verifyStaffPassword(password, account.password_hash)) {
    return { ok: false, error: 'Email o contraseña incorrectos.' };
  }
  const token = await sealIsolatedSession({
    sub: account.profile_id,
    email: account.email,
  });
  cookies().set({
    name: ISOLATED_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    path: '/',
    maxAge: 60 * 60 * 8,
  });
  return { ok: true };
}
