'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { BrandLogo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { safePasswordRecoveryNextPath } from '@/lib/auth/password-recovery-shared';
import {
  appEnvFromHostname,
  assertAuthLinkEnvMatch,
} from '@/lib/email/auth-callback-url';

/**
 * El OTP de recovery solo se consume al pulsar Continuar → /auth/recovery.
 */
export function RecoveryOpenClient() {
  const searchParams = useSearchParams();
  const [going, setGoing] = useState(false);

  const parsed = useMemo(() => {
    const tokenHash = (searchParams.get('token_hash') ?? '').trim();
    const otpType = (searchParams.get('type') ?? 'recovery').trim();
    const nextPath = safePasswordRecoveryNextPath(searchParams.get('next'));
    const linkAppEnv = searchParams.get('app_env');

    if (typeof window !== 'undefined') {
      const hostEnv = appEnvFromHostname(window.location.hostname);
      const envMatch = assertAuthLinkEnvMatch({
        linkAppEnv,
        hostAppEnv: hostEnv,
      });
      if (!envMatch.ok) {
        return { ok: false as const, message: envMatch.error };
      }
    }

    if (!tokenHash || otpType !== 'recovery') {
      return {
        ok: false as const,
        message:
          'El enlace de recuperación no es válido o ha caducado. Solicita uno nuevo.',
      };
    }

    const params = new URLSearchParams({
      token_hash: tokenHash,
      type: 'recovery',
    });
    if (linkAppEnv) params.set('app_env', linkAppEnv);
    if (nextPath) params.set('next', nextPath);

    return {
      ok: true as const,
      continueHref: `/auth/recovery?${params.toString()}`,
      retryHref: nextPath
        ? `/forgot-password?next=${encodeURIComponent(nextPath)}`
        : '/forgot-password',
    };
  }, [searchParams]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <div className="mb-8">
        <BrandLogo size={96} showTagline />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-soft-lg">
        {parsed.ok ? (
          <>
            <h1 className="text-xl font-semibold text-foreground">
              Restablecer contraseña
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Pulsa continuar para elegir una nueva contraseña. El enlace solo
              se usa en este paso.
            </p>
            <Button
              className="mt-6 h-11 w-full"
              disabled={going}
              onClick={() => {
                setGoing(true);
                window.location.assign(parsed.continueHref);
              }}
            >
              {going ? 'Continuando…' : 'Continuar'}
            </Button>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold text-foreground">
              Enlace no válido
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{parsed.message}</p>
            <Button asChild variant="outline" className="mt-6 h-11 w-full">
              <Link href="/forgot-password">Solicitar un enlace nuevo</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
