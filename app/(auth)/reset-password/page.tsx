import { redirect } from 'next/navigation';

import { createClient } from '@/lib/supabase/server';
import { ResetPasswordForm } from '@/app/(auth)/reset-password/reset-password-form';
import { safePasswordRecoveryNextPath } from '@/lib/auth/password-recovery-shared';

export const dynamic = 'force-dynamic';

/**
 * Establecer nueva contraseña tras recovery.
 * Exige sesión Auth válida (creada por /auth/recovery). Sin sesión → solicitud.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams?: { next?: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const nextPath = safePasswordRecoveryNextPath(searchParams?.next);

  if (!user) {
    const params = new URLSearchParams({ error: 'recovery_invalid' });
    if (nextPath) params.set('next', nextPath);
    redirect(`/forgot-password?${params.toString()}`);
  }

  return <ResetPasswordForm nextPath={nextPath} />;
}
