'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { BrandLogo } from '@/components/brand';
import { Button } from '@/components/ui/button';
import {
  appEnvFromHostname,
  assertAuthLinkEnvMatch,
} from '@/lib/email/auth-callback-url';

const ALLOWED_OTP = new Set(['invite', 'magiclink', 'email']);
const ALLOWED_NEXT = new Set(['/first-access', '/auth/invitations']);

/**
 * Cliente de /auth/invite-open.
 * El OTP solo se consume al pulsar Continuar → /auth/callback.
 */
export function InviteOpenClient() {
  const searchParams = useSearchParams();
  const [going, setGoing] = useState(false);

  const parsed = useMemo(() => {
    const tokenHash = (searchParams.get('token_hash') ?? '').trim();
    const otpType = (searchParams.get('type') ?? '').trim();
    const rawNext = searchParams.get('next');
    const linkAppEnv = searchParams.get('app_env');

    if (typeof window !== 'undefined') {
      const hostEnv = appEnvFromHostname(window.location.hostname);
      const envMatch = assertAuthLinkEnvMatch({
        linkAppEnv,
        hostAppEnv: hostEnv,
      });
      if (!envMatch.ok) {
        return { ok: false as const, reason: 'env' as const, message: envMatch.error };
      }
    }

    if (!tokenHash || !ALLOWED_OTP.has(otpType)) {
      return { ok: false as const, reason: 'invalid' as const };
    }

    let nextPath = '/first-access';
    if (rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')) {
      const pathOnly = rawNext.split('?')[0]?.split('#')[0] ?? '';
      if (ALLOWED_NEXT.has(pathOnly)) {
        if (pathOnly === '/auth/invitations') {
          const qIndex = rawNext.indexOf('?');
          if (qIndex !== -1) {
            const params = new URLSearchParams(rawNext.slice(qIndex + 1));
            const forEmail = (params.get('for') ?? '').trim().toLowerCase();
            if (forEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forEmail)) {
              nextPath = `/auth/invitations?for=${encodeURIComponent(forEmail)}`;
            } else {
              nextPath = '/auth/invitations';
            }
          } else {
            nextPath = '/auth/invitations';
          }
        } else {
          nextPath = pathOnly;
        }
      }
    }

    const callbackParams = new URLSearchParams({
      token_hash: tokenHash,
      type: otpType,
      next: nextPath,
    });
    if (linkAppEnv) callbackParams.set('app_env', linkAppEnv);

    return {
      ok: true as const,
      callbackHref: `/auth/callback?${callbackParams.toString()}`,
      isStaging: (linkAppEnv ?? '').toLowerCase() === 'staging',
    };
  }, [searchParams]);

  function handleContinue() {
    if (!parsed.ok || going) return;
    setGoing(true);
    window.location.assign(parsed.callbackHref);
  }

  if (!parsed.ok) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
        <BrandLogo size={96} showTagline />
        <div className="mt-8 w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-soft-lg">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {parsed.reason === 'env' ? 'Enlace de otro entorno' : 'Enlace no válido'}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {parsed.reason === 'env'
              ? parsed.message
              : 'Este enlace de invitación está incompleto o no es válido. Solicita una nueva invitación a FarmaFácil.'}
          </p>
          <Button asChild className="mt-6 w-full" variant="outline">
            <Link href="/login">Ir al inicio de sesión</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <BrandLogo size={96} showTagline />
      <div className="mt-8 w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-soft-lg">
        {parsed.isStaging ? (
          <p className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
            Entorno STAGING / PRUEBAS — no es producción
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Completar acceso
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Pulsa continuar para validar tu invitación y establecer tu acceso.
          Este paso evita que el enlace se use automáticamente al abrir el
          correo.
        </p>
        <Button
          className="mt-6 w-full"
          onClick={handleContinue}
          disabled={going}
        >
          {going ? 'Redirigiendo…' : 'Continuar'}
        </Button>
      </div>
    </div>
  );
}
