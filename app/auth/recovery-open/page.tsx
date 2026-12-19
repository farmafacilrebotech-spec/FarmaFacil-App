import { Suspense } from 'react';

import { RecoveryOpenClient } from '@/components/auth/recovery-open-client';

export const dynamic = 'force-dynamic';

/**
 * Landing del email de recuperación.
 * No llama a verifyOtp en el GET (evita que un prefetch consuma el OTP).
 */
export default function RecoveryOpenPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background px-4 text-sm text-muted-foreground">
          Cargando recuperación…
        </div>
      }
    >
      <RecoveryOpenClient />
    </Suspense>
  );
}
