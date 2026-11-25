'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { isolatedCatalogConfigured } from '@/lib/catalog/isolated-env';
import { ISOLATED_SESSION_COOKIE } from '@/lib/catalog/isolated-session';
import { signOutAndClearCookies } from '@/lib/auth/sign-out';

/**
 * Única acción de logout de FarmaFácil (SuperAdmin y farmacia).
 * Revoca sesión, limpia cookies SSR y redirige a /login.
 * No basta con router.push('/login').
 */
export async function signOutAction() {
  if (isolatedCatalogConfigured()) {
    cookies().set({
      name: ISOLATED_SESSION_COOKIE,
      value: '',
      path: '/',
      maxAge: 0,
    });
    redirect('/login');
  }
  await signOutAndClearCookies();
  redirect('/login');
}
