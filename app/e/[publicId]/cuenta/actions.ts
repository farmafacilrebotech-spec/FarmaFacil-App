'use server';

import { revalidatePath } from 'next/cache';

import {
  authAppEnvLabel,
  getAppBaseUrl,
  isLocalHost,
  STAGING_APP_URL,
  isStagingAppEnv,
} from '@/lib/auth/app-url';
import { createClient } from '@/lib/supabase/server';
import { looksLikeObfuscatedExistingSignup } from '@/lib/customer/account-kind';
import {
  getCustomerProfile,
  listCustomerAddresses,
} from '@/lib/customer/queries';
import { validateCustomerRegister } from '@/lib/customer/validation';

/**
 * Base para emails Auth del área cliente.
 * Nunca omite el redirect (Site URL de Supabase suele ser localhost) ni
 * envía localhost en STAGING.
 */
function customerAuthAppBase(): string | null {
  const base = getAppBaseUrl();
  if (isStagingAppEnv()) {
    if (!base || isLocalHost(base)) return STAGING_APP_URL;
    return base;
  }
  if (!base || isLocalHost(base)) return null;
  return base;
}

export type CustomerActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code?: string };

function revalidateCuenta(publicId?: string) {
  revalidatePath('/cuenta');
  revalidatePath('/cuenta/mis-farmacias');
  if (publicId) {
    revalidatePath(`/e/${publicId}/cuenta`);
    revalidatePath(`/e/${publicId}/cuenta/perfil`);
    revalidatePath(`/e/${publicId}/cuenta/direcciones`);
    revalidatePath(`/e/${publicId}/cuenta/pedidos`);
  }
}

/**
 * Registro cliente vía Auth. No inicia sesión si el proyecto exige confirmar email.
 */
export async function registerCustomerAction(input: {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  password: string;
  passwordConfirm: string;
  privacyAccepted: boolean;
  marketingConsent: boolean;
  publicId?: string;
}): Promise<
  CustomerActionResult<{ needsEmailConfirmation: boolean; email: string }>
> {
  const parsed = validateCustomerRegister(input);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const supabase = createClient();
  const appBase = customerAuthAppBase();
  if (!appBase) {
    return {
      ok: false,
      error:
        'No se ha podido preparar el enlace de confirmación (URL de app no configurada).',
      code: 'not_configured',
    };
  }
  const afterConfirm = input.publicId
    ? `/e/${input.publicId}/cuenta`
    : '/cuenta/mis-farmacias';
  const emailRedirectTo = `${appBase}/auth/callback?next=${encodeURIComponent(afterConfirm)}&app_env=${authAppEnvLabel()}`;

  const { data, error } = await supabase.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: {
      emailRedirectTo,
      data: {
        account_kind: 'customer',
        first_name: parsed.firstName,
        last_name: parsed.lastName,
        full_name: parsed.fullName,
        phone: parsed.phone,
        privacy_accepted: 'true',
        marketing_consent: parsed.marketingConsent ? 'true' : 'false',
      },
    },
  });

  if (error) {
    const m = error.message.toLowerCase();
    if (m.includes('already registered') || m.includes('already been registered')) {
      return {
        ok: false,
        error:
          'Si ya tienes cuenta FarmaFácil, inicia sesión. El personal puede activar Cliente desde Mi cuenta.',
        code: 'email_taken',
      };
    }
    console.error('[customer] signUp', error.message);
    return { ok: false, error: 'No se ha podido crear la cuenta. Inténtalo de nuevo.' };
  }

  const user = data.user;
  const session = data.session;

  // Confirmaciones ON: Auth ofusca emails existentes (user sin identities / sin sesión).
  if (looksLikeObfuscatedExistingSignup({ session, user })) {
    return {
      ok: false,
      error:
        'Si ya tienes cuenta FarmaFácil, inicia sesión. El personal puede activar Cliente desde Mi cuenta.',
      code: 'email_taken',
    };
  }

  // Si no hay sesión, Auth exige confirmación de email (no fingir login).
  const needsEmailConfirmation = !session;

  if (user && session) {
    // Consent / datos: el trigger ya fijó account_kind=customer.
    // No forzar account_kind aquí (el protect trigger lo bloquearía en staff→customer).
    await supabase
      .from('profiles')
      .update({
        first_name: parsed.firstName,
        last_name: parsed.lastName,
        full_name: parsed.fullName,
        phone: parsed.phone,
        privacy_accepted_at: new Date().toISOString(),
        marketing_consent_at: parsed.marketingConsent
          ? new Date().toISOString()
          : null,
      })
      .eq('id', user.id);
  }

  revalidateCuenta(input.publicId);
  return {
    ok: true,
    needsEmailConfirmation,
    email: parsed.email,
  };
}

/**
 * Reenvío de correo de confirmación (cliente). Conserva contexto farmacia.
 * No crea un segundo usuario si el email ya existe.
 */
export async function resendCustomerConfirmationAction(input: {
  email: string;
  publicId?: string;
}): Promise<CustomerActionResult<{ email: string }>> {
  const email = (input.email ?? '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'El email no es válido.', code: 'validation' };
  }
  const appBase = customerAuthAppBase();
  if (!appBase) {
    return {
      ok: false,
      error:
        'No se ha podido preparar el enlace de confirmación (URL de app no configurada).',
      code: 'not_configured',
    };
  }
  const afterConfirm = input.publicId
    ? `/e/${input.publicId}/cuenta`
    : '/cuenta/mis-farmacias';
  const emailRedirectTo = `${appBase}/auth/callback?next=${encodeURIComponent(afterConfirm)}&app_env=${authAppEnvLabel()}`;

  const supabase = createClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo },
  });
  if (error) {
    console.error('[customer] resend confirmation', error.message);
    return {
      ok: false,
      error:
        'No se ha podido reenviar el correo. Si ya confirmaste, inicia sesión.',
    };
  }
  return { ok: true, email };
}

/**
 * Activación voluntaria del área cliente (staff → both) vía RPC 071.
 * Registra consentimiento en servidor; no eleva permisos de panel.
 */
export async function enableCustomerSelfAction(input: {
  privacyAccepted: boolean;
  marketingConsent: boolean;
  firstName?: string;
  lastName?: string;
  phone?: string;
  publicId?: string;
}): Promise<
  CustomerActionResult<{ accountKind: string; previousKind: string }>
> {
  if (!input.privacyAccepted) {
    return {
      ok: false,
      error: 'Debes aceptar las condiciones y la política de privacidad.',
      code: 'privacy_required',
    };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Debes iniciar sesión.', code: 'unauthenticated' };
  }

  const { data, error } = await supabase.rpc('ff_customer_enable_self_v1', {
    p_privacy_accepted: true,
    p_marketing_consent: Boolean(input.marketingConsent),
    p_first_name: input.firstName?.trim() || null,
    p_last_name: input.lastName?.trim() || null,
    p_phone: input.phone?.trim() || null,
  });

  if (error) {
    console.error('[customer] enable_self', error.code, error.message);
    if (
      error.code === '42883' ||
      error.message.toLowerCase().includes('does not exist')
    ) {
      return {
        ok: false,
        error: 'Falta aplicar la migración 071 (doble rol).',
        code: 'migration_missing',
      };
    }
    return { ok: false, error: 'No se ha podido activar el área cliente.' };
  }

  const body = data as {
    status?: string;
    account_kind?: string;
    previous_kind?: string;
  };

  if (body?.status === 'privacy_required') {
    return {
      ok: false,
      error: 'Debes aceptar las condiciones y la política de privacidad.',
      code: 'privacy_required',
    };
  }
  if (body?.status !== 'ok') {
    return {
      ok: false,
      error: 'No se ha podido activar el área cliente.',
      code: body?.status,
    };
  }

  revalidateCuenta(input.publicId);
  return {
    ok: true,
    accountKind: String(body.account_kind ?? 'both'),
    previousKind: String(body.previous_kind ?? 'staff'),
  };
}

export async function updateCustomerProfileAction(input: {
  firstName: string;
  lastName: string;
  phone: string;
  marketingConsent: boolean;
  publicId?: string;
}): Promise<CustomerActionResult> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (firstName.length < 2 || lastName.length < 2) {
    return { ok: false, error: 'Nombre y apellidos son obligatorios.' };
  }

  const { normalizeSpanishPhone } = await import(
    '@/lib/kiosk/public-catalog-request-validation'
  );
  const phone = normalizeSpanishPhone(input.phone);
  if (!phone) {
    return { ok: false, error: 'Teléfono no válido.' };
  }

  const supabase = createClient();
  const { error } = await supabase
    .from('profiles')
    .update({
      first_name: firstName,
      last_name: lastName,
      full_name: `${firstName} ${lastName}`.trim(),
      phone,
      marketing_consent_at: input.marketingConsent
        ? profile.profile.marketingConsentAt ?? new Date().toISOString()
        : null,
    })
    .eq('id', profile.profile.id);

  if (error) {
    console.error('[customer] update profile', error.code, error.message);
    return { ok: false, error: 'No se ha podido guardar el perfil.' };
  }

  revalidateCuenta(input.publicId);
  return { ok: true };
}

export async function requestCustomerEmailChangeAction(input: {
  email: string;
  publicId?: string;
}): Promise<CustomerActionResult<{ emailChangePending: boolean }>> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Indica un email válido.' };
  }
  if (email === profile.profile.email.toLowerCase()) {
    return { ok: false, error: 'El email indicado ya es el de tu cuenta.' };
  }

  const supabase = createClient();
  const { error: emailError } = await supabase.auth.updateUser({ email });
  if (emailError) {
    console.error('[customer] update email', emailError.message);
    return {
      ok: false,
      error:
        'No se ha podido solicitar el cambio de email. Comprueba que no esté en uso.',
    };
  }

  revalidateCuenta(input.publicId);
  return { ok: true, emailChangePending: true };
}

export async function upsertCustomerAddressAction(input: {
  id?: string | null;
  label?: string | null;
  recipientName?: string | null;
  line1: string;
  line2?: string | null;
  postalCode: string;
  city: string;
  province?: string | null;
  isDefault?: boolean;
  publicId?: string;
}): Promise<CustomerActionResult<{ addressId: string }>> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const line1 = input.line1.trim();
  const postalCode = input.postalCode.trim();
  const city = input.city.trim();
  if (!line1 || !postalCode || !city) {
    return { ok: false, error: 'Completa dirección, código postal y ciudad.' };
  }

  const supabase = createClient();
  const makeDefault = Boolean(input.isDefault);
  const payload = {
    profile_id: profile.profile.id,
    label: input.label?.trim() || null,
    recipient_name: input.recipientName?.trim() || null,
    line1,
    line2: input.line2?.trim() || null,
    postal_code: postalCode,
    city,
    province: input.province?.trim() || null,
    country_code: 'ES',
    is_default: makeDefault,
  };

  if (makeDefault) {
    let clearQuery = supabase
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('profile_id', profile.profile.id)
      .eq('is_default', true);
    if (input.id) clearQuery = clearQuery.neq('id', input.id);
    const { error: clearError } = await clearQuery;
    if (clearError) {
      console.error(
        '[customer] address default clear',
        clearError.code,
        clearError.message
      );
      return { ok: false, error: 'No se ha podido actualizar la dirección.' };
    }
  }

  if (input.id) {
    const { error } = await supabase
      .from('customer_addresses')
      .update(payload)
      .eq('id', input.id)
      .eq('profile_id', profile.profile.id);
    if (error) {
      console.error('[customer] address update', error.code, error.message);
      return { ok: false, error: 'No se ha podido actualizar la dirección.' };
    }
    revalidateCuenta(input.publicId);
    return { ok: true, addressId: input.id };
  }

  const { data, error } = await supabase
    .from('customer_addresses')
    .insert(payload)
    .select('id')
    .maybeSingle();

  if (error || !data?.id) {
    console.error('[customer] address insert', error?.code, error?.message);
    return { ok: false, error: 'No se ha podido guardar la dirección.' };
  }

  revalidateCuenta(input.publicId);
  return { ok: true, addressId: data.id as string };
}

export async function deleteCustomerAddressAction(input: {
  id: string;
  publicId?: string;
}): Promise<CustomerActionResult> {
  const profile = await getCustomerProfile();
  if (!profile.ok) return { ok: false, error: profile.error };

  const supabase = createClient();
  const { error } = await supabase
    .from('customer_addresses')
    .delete()
    .eq('id', input.id)
    .eq('profile_id', profile.profile.id);

  if (error) {
    return { ok: false, error: 'No se ha podido eliminar la dirección.' };
  }
  revalidateCuenta(input.publicId);
  return { ok: true };
}

export async function signOutCustomerAction(publicId?: string): Promise<CustomerActionResult> {
  const supabase = createClient();
  await supabase.auth.signOut();
  revalidateCuenta(publicId);
  return { ok: true };
}

/** Reexport útil para páginas server. */
export { getCustomerProfile, listCustomerAddresses };
