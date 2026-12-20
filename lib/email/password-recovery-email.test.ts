import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  PASSWORD_RECOVERY_FROM_NAME,
  PASSWORD_RECOVERY_LOGO_URL,
  PASSWORD_RECOVERY_SUBJECT,
  buildPasswordRecoveryEmailHtml,
  buildPasswordRecoveryEmailText,
  passwordRecoveryFromHeader,
  sendPasswordRecoveryEmail,
} from './password-recovery-email.ts';

const FIXTURE_URL =
  'https://app.farmafacil.solutions/auth/recovery-open?token_hash=ficticio&type=recovery';
const FIXTURE_EMAIL = 'cliente@farmacia.example';

describe('password-recovery-email', () => {
  it('presenta la plantilla corporativa con variables ya interpretadas', () => {
    const html = buildPasswordRecoveryEmailHtml({
      actionUrl: FIXTURE_URL,
      email: FIXTURE_EMAIL,
    });

    assert.match(html, /background-color:#1ABBB3/);
    assert.match(html, new RegExp(PASSWORD_RECOVERY_LOGO_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(html, /Tu farmacia, más cerca de tus clientes/);
    assert.match(html, /Establecer nueva contraseña/);
    assert.match(html, /www\.farmafacil\.solutions/);
    assert.match(html, /soporte@farmafacil\.solutions/);
    assert.match(html, /cliente@farmacia\.example/);
    assert.match(html, /token_hash=ficticio/);
    assert.equal((html.match(/href="https:\/\/app\.farmafacil\.solutions\/auth\/recovery-open/g) ?? []).length, 2);
    assert.doesNotMatch(html, /\{\{[^}]+\}\}/);
    assert.doesNotMatch(html, /farmafacil-staging|STAGING|vercel\.app/i);
  });

  it('marca solo el entorno de staging y no cambia el diseño de producción', () => {
    const html = buildPasswordRecoveryEmailHtml({
      actionUrl: FIXTURE_URL,
      email: FIXTURE_EMAIL,
      staging: true,
    });
    assert.match(html, /CORREO DE PRUEBAS \(STAGING\)/);
    assert.match(html, /Establecer nueva contraseña/);
  });

  it('usa el nombre visible de seguridad y conserva la dirección del entorno', () => {
    assert.equal(
      passwordRecoveryFromHeader('contacto@farmafacil.solutions'),
      'FarmaFácil | Seguridad <contacto@farmafacil.solutions>'
    );
    assert.equal(
      passwordRecoveryFromHeader(
        'FarmaFácil <contacto@farmafacil.solutions>'
      ),
      'FarmaFácil | Seguridad <contacto@farmafacil.solutions>'
    );
    assert.equal(
      passwordRecoveryFromHeader('otro@example.test'),
      'FarmaFácil | Seguridad <otro@example.test>'
    );
    assert.equal(passwordRecoveryFromHeader(''), null);
    assert.equal(PASSWORD_RECOVERY_FROM_NAME, 'FarmaFácil | Seguridad');
    assert.equal(PASSWORD_RECOVERY_SUBJECT, 'Restablece tu contraseña');
  });

  it('el texto plano tampoco deja variables de plantilla', () => {
    const text = buildPasswordRecoveryEmailText({
      actionUrl: FIXTURE_URL,
      email: FIXTURE_EMAIL,
    });
    assert.match(text, /cliente@farmacia\.example/);
    assert.match(text, /token_hash=ficticio/);
    assert.doesNotMatch(text, /\{\{[^}]+\}\}/);
  });

  it('cada solicitud de recuperación produce un único envío', async () => {
    const recovery = readFileSync(
      new URL('../auth/password-recovery.ts', import.meta.url),
      'utf8'
    );
    const forgot = readFileSync(
      new URL('../../app/(auth)/forgot-password/actions.ts', import.meta.url),
      'utf8'
    );
    const membership = readFileSync(
      new URL(
        '../../app/(app)/farmacias/membership-actions.ts',
        import.meta.url
      ),
      'utf8'
    );
    assert.equal(
      (recovery.match(/sendPasswordRecoveryEmail\(/g) ?? []).length,
      1
    );
    assert.match(forgot, /requestPasswordRecoveryEmail\(/);
    assert.match(membership, /requestPasswordRecoveryEmail\(/);

    const previous = {
      EMAIL_FROM: process.env.EMAIL_FROM,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
      FF_APP_ENV: process.env.FF_APP_ENV,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      FF_FORCE_STAGING_EMAIL_PREFIX: process.env.FF_FORCE_STAGING_EMAIL_PREFIX,
    };
    process.env.EMAIL_FROM = 'contacto@farmafacil.solutions';
    process.env.RESEND_API_KEY = 'test-not-a-real-key';
    process.env.NEXT_PUBLIC_APP_ENV = 'production';
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.farmafacil.solutions';
    delete process.env.FF_APP_ENV;
    delete process.env.FF_FORCE_STAGING_EMAIL_PREFIX;

    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<
        string,
        unknown
      >;
      calls.push({ url: String(input), body });
      return new Response(JSON.stringify({ id: 'simulado' }), { status: 200 });
    }) as typeof fetch;

    try {
      const sent = await sendPasswordRecoveryEmail({
        to: FIXTURE_EMAIL,
        actionUrl: FIXTURE_URL,
      });
      assert.equal(sent.ok, true);
      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.url, 'https://api.resend.com/emails');
      assert.equal(
        calls[0]?.body.from,
        'FarmaFácil | Seguridad <contacto@farmafacil.solutions>'
      );
      assert.equal(calls[0]?.body.subject, 'Restablece tu contraseña');
      assert.deepEqual(calls[0]?.body.to, [FIXTURE_EMAIL]);
      const html = String(calls[0]?.body.html);
      assert.match(html, /Establecer nueva contraseña/);
      assert.doesNotMatch(html, /\{\{[^}]+\}\}/);
      assert.doesNotMatch(String(calls[0]?.body.subject), /STAGING/);
    } finally {
      globalThis.fetch = originalFetch;
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
