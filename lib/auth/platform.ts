import { cache } from 'react';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { isolatedCatalogConfigured } from '@/lib/catalog/isolated-env';
import { createClient } from '@/lib/supabase/server';

export type CurrentProfile = {
  id: string;
  email: string;
  fullName: string | null;
  /** Preferencia de farmacia; nunca autoriza por sí sola. */
  lastPharmacyId: string | null;
  /** staff | customer | both (071). Panel nunca se autoriza solo por both. */
  accountKind: 'staff' | 'customer' | 'both';
};

export type PlatformAccessResult =
  | { status: 'unauthenticated' }
  | {
      status: 'authorized';
      profile: CurrentProfile;
      /** SuperAdmin total vs soporte con acceso acotado al shell. */
      platformScope: 'superadmin' | 'support';
    }
  | { status: 'forbidden'; profile: CurrentProfile }
  | { status: 'error'; message: string; email?: string };

/**
 * Comprueba PLATFORM_SUPERADMIN solo vía:
 * platform_user_roles → platform_roles (key).
 * Respeta RLS (el usuario puede leer sus propios roles).
 * cache() evita repetir el mismo check en un request RSC.
 */
export const hasPlatformSuperAdminRole = cache(
  async (
    profileId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const supabase = createClient();

    const { data, error } = await supabase
      .from('platform_user_roles')
      .select(
        `
      id,
      platform_roles!inner (
        key
      )
    `
      )
      .eq('profile_id', profileId)
      .eq('platform_roles.key', 'PLATFORM_SUPERADMIN')
      .maybeSingle();

    if (error) {
      console.error('platform role check failed:', error.code, error.message);
      return { ok: false, error: error.message };
    }

    return { ok: data != null };
  }
);

/** PLATFORM_SUPPORT (soporte técnico / kioskos). */
export const hasPlatformSupportRole = cache(
  async (
    profileId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const supabase = createClient();

    const { data, error } = await supabase
      .from('platform_user_roles')
      .select(
        `
      id,
      platform_roles!inner (
        key
      )
    `
      )
      .eq('profile_id', profileId)
      .eq('platform_roles.key', 'PLATFORM_SUPPORT')
      .maybeSingle();

    if (error) {
      console.error('platform support role check failed:', error.code, error.message);
      return { ok: false, error: error.message };
    }

    return { ok: data != null };
  }
);

/**
 * Comprueba un permiso de plataforma vía helper SQL ff_has_platform_permission.
 * Usa la sesión del usuario (JWT); no service_role.
 * cache() deduplica la misma permissionKey dentro del request.
 */
export const hasPlatformPermission = cache(
  async (
    permissionKey: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const supabase = createClient();

    const { data, error } = await supabase.rpc('ff_has_platform_permission', {
      p_permission_key: permissionKey,
    });

    if (error) {
      console.error(
        'platform permission check failed:',
        error.code,
        error.message
      );
      return { ok: false, error: error.message };
    }

    return { ok: data === true };
  }
);

export const getCurrentProfile = cache(async (): Promise<{
  profile: CurrentProfile | null;
  error?: string;
  authenticated: boolean;
}> => {
  const supabase = createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) {
    console.error('auth getUser failed:', userError.message);
    return { profile: null, authenticated: false, error: userError.message };
  }

  if (!user) {
    return { profile: null, authenticated: false };
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, last_pharmacy_id, account_kind')
    .eq('id', user.id)
    .maybeSingle();

  if (error) {
    console.error('profile load failed:', error.code, error.message);
    // Si falta la columna account_kind (migración 064 no aplicada), reintentar sin ella.
    if (
      error.message.toLowerCase().includes('account_kind') ||
      error.code === '42703'
    ) {
      const fallback = await supabase
        .from('profiles')
        .select('id, email, full_name, last_pharmacy_id')
        .eq('id', user.id)
        .maybeSingle();
      if (fallback.error || !fallback.data) {
        return {
          profile: null,
          authenticated: true,
          error: fallback.error?.message ?? error.message,
        };
      }
      return {
        authenticated: true,
        profile: {
          id: fallback.data.id,
          email: fallback.data.email,
          fullName: fallback.data.full_name,
          lastPharmacyId:
            typeof fallback.data.last_pharmacy_id === 'string'
              ? fallback.data.last_pharmacy_id
              : null,
          accountKind: 'staff',
        },
      };
    }
    return {
      profile: null,
      authenticated: true,
      error: error.message,
    };
  }

  if (!profile) {
    return {
      authenticated: true,
      profile: {
        id: user.id,
        email: user.email ?? '',
        fullName: null,
        lastPharmacyId: null,
        accountKind: 'staff',
      },
    };
  }

  const rawKind = String(
    (profile as { account_kind?: string }).account_kind ?? 'staff'
  )
    .trim()
    .toLowerCase();
  const kind =
    rawKind === 'both'
      ? 'both'
      : rawKind === 'customer'
        ? 'customer'
        : 'staff';

  return {
    authenticated: true,
    profile: {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      lastPharmacyId:
        typeof profile.last_pharmacy_id === 'string'
          ? profile.last_pharmacy_id
          : null,
      accountKind: kind,
    },
  };
});

/**
 * Resolución única de acceso al panel de plataforma.
 * Nunca trata un error RBAC como "sin sesión".
 */
export const resolvePlatformAccess = cache(
  async (): Promise<PlatformAccessResult> => {
    if (isolatedCatalogConfigured()) {
      const access = await requireIsolatedSuperAdmin();
      if (access.status === 'unauthenticated') return { status: 'unauthenticated' };
      if (access.status === 'forbidden') {
        return {
          status: 'forbidden',
          profile: {
            id: 'isolated-denied',
            email: access.email,
            fullName: null,
            lastPharmacyId: null,
            accountKind: 'staff',
          },
        };
      }
      return {
        status: 'authorized',
        platformScope: 'superadmin',
        profile: {
          id: access.staff.profile_id,
          email: access.staff.email,
          fullName: access.staff.full_name,
          lastPharmacyId: null,
          accountKind: 'staff',
        },
      };
    }

    const { profile, authenticated, error } = await getCurrentProfile();

    if (!authenticated) {
      return { status: 'unauthenticated' };
    }

    if (error || !profile) {
      return {
        status: 'error',
        message: error ?? 'No se ha podido cargar el perfil.',
        email: profile?.email,
      };
    }

    const role = await hasPlatformSuperAdminRole(profile.id);

    if (role.error) {
      return {
        status: 'error',
        message: role.error,
        email: profile.email,
      };
    }

    if (role.ok) {
      return { status: 'authorized', profile, platformScope: 'superadmin' };
    }

    // Soporte: entra al shell solo si tiene inventario (o rol SUPPORT).
    const support = await hasPlatformSupportRole(profile.id);
    if (support.error) {
      return {
        status: 'error',
        message: support.error,
        email: profile.email,
      };
    }

    const inventoryRead = await hasPlatformPermission(
      'platform.kiosk_inventory.read'
    );
    if (support.ok || inventoryRead.ok) {
      return { status: 'authorized', profile, platformScope: 'support' };
    }

    return { status: 'forbidden', profile };
  }
);
