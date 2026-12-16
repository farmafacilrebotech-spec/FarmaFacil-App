import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { buildInviteOpenUrl } from './auth-callback-url.ts';
import { getAppBaseUrl } from '../auth/app-url.ts';
import {
  assertCorporateEmailRecipientsAllowed,
  assertPharmacyInviteRecipientAllowed,
  isTestRecipientAllowlistEnforced,
  missingTestRecipientAllowlistMessage,
  parseCorporateEmailTestRecipients,
} from './send-recipient-allowlist.ts';

const stagingListEnv = {
  FF_APP_ENV: 'staging',
  NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
  FF_CORPORATE_EMAIL_TEST_RECIPIENTS: 'pilar.reyesbononat@gmail.com',
};

describe('parseCorporateEmailTestRecipients', () => {
  it('null si no hay variable', () => {
    assert.equal(parseCorporateEmailTestRecipients({}), null);
  });

  it('parsea CSV normalizado', () => {
    const list = parseCorporateEmailTestRecipients({
      FF_CORPORATE_EMAIL_TEST_RECIPIENTS:
        'Pilar.ReyesBononat@gmail.com, other@example.com',
    });
    assert.deepEqual(list, [
      'pilar.reyesbononat@gmail.com',
      'other@example.com',
    ]);
  });
});

describe('assertCorporateEmailRecipientsAllowed', () => {
  it('pasa sin allowlist', () => {
    const r = assertCorporateEmailRecipientsAllowed(['anyone@x.com'], {});
    assert.equal(r.ok, true);
  });

  it('en STAGING permite destinatario de prueba', () => {
    const r = assertCorporateEmailRecipientsAllowed(
      ['pilar.reyesbononat@gmail.com'],
      stagingListEnv
    );
    assert.equal(r.ok, true);
  });

  it('en STAGING bloquea fuera de allowlist', () => {
    const r = assertCorporateEmailRecipientsAllowed(['otro@x.com'], stagingListEnv);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /restringido|No permitido/i);
  });

  it('en STAGING permite alias + de Gmail del buzón autorizado', () => {
    const r = assertCorporateEmailRecipientsAllowed(
      ['pilar.reyesbononat+aurelia-qa@gmail.com'],
      stagingListEnv
    );
    assert.equal(r.ok, true);
  });

  it('en producción no aplica la lista a ningún circuito', () => {
    const env = {
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_URL: 'https://app.farmafacil.solutions',
      FF_CORPORATE_EMAIL_TEST_RECIPIENTS: 'qa.prueba@gmail.com',
      FF_CORPORATE_EMAIL_SEND_ENABLED: '1',
      FF_CORPORATE_EMAIL_DRY_RUN: '0',
    };
    assert.equal(isTestRecipientAllowlistEnforced(env), false);
    assert.equal(missingTestRecipientAllowlistMessage(env), null);
    for (const email of [
      'info@farmafacil.solutions',
      'farmacia.no.registrada@ejemplo.es',
      'piloto@cliente.com',
    ]) {
      const r = assertCorporateEmailRecipientsAllowed([email], env);
      assert.equal(r.ok, true);
    }
  });

  it('en STAGING sin lista el envío real sigue bloqueado', () => {
    const message = missingTestRecipientAllowlistMessage({
      FF_APP_ENV: 'staging',
      NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
    });
    assert.match(message ?? '', /FF_CORPORATE_EMAIL_TEST_RECIPIENTS/);
  });
});

const productionInviteEnv = {
  NODE_ENV: 'production',
  NEXT_PUBLIC_APP_URL: 'https://app.farmafacil.solutions',
  FF_CORPORATE_EMAIL_TEST_RECIPIENTS: 'qa.prueba@gmail.com',
  FF_CORPORATE_EMAIL_SEND_ENABLED: '1',
  FF_CORPORATE_EMAIL_DRY_RUN: '0',
};

describe('invitación de propietario según entorno', () => {
  it('en producción deja pasar info@ aunque exista la lista de prueba', () => {
    const r = assertPharmacyInviteRecipientAllowed(
      'info@farmafacil.solutions',
      productionInviteEnv
    );
    assert.equal(r.ok, true);
  });

  it('en STAGING sigue bloqueando un destinatario fuera de la lista', () => {
    const r = assertPharmacyInviteRecipientAllowed(
      'info@farmafacil.solutions',
      {
        ...productionInviteEnv,
        FF_APP_ENV: 'staging',
        NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
      }
    );
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /restringido/);
  });

  it('en STAGING sigue permitiendo el destinatario de la lista', () => {
    const r = assertPharmacyInviteRecipientAllowed('qa.prueba@gmail.com', {
      ...productionInviteEnv,
      FF_APP_ENV: 'staging',
      NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
    });
    assert.equal(r.ok, true);
  });

  it('el enlace de producción sale de app.farmafacil.solutions', () => {
    const base = getAppBaseUrl(productionInviteEnv);
    assert.equal(base, 'https://app.farmafacil.solutions');
    const url = buildInviteOpenUrl({
      appBaseUrl: base!,
      hashedToken: 'token-de-prueba',
      otpType: 'invite',
      nextPath: '/first-access',
      appEnv: 'production',
    });
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://app.farmafacil.solutions');
    assert.equal(parsed.pathname, '/auth/invite-open');
    assert.equal(parsed.searchParams.get('app_env'), 'production');
    assert.equal(url.includes('localhost'), false);
    assert.equal(url.includes('farmafacil-staging'), false);
    assert.equal(url.includes('staging.farmafacil.solutions'), false);
  });
});

describe('circuitos que no deben imponer la lista en producción', () => {
  const root = path.resolve(import.meta.dirname, '../..');

  it('presupuestos, contratos, compositor e invitaciones pasan por la misma decisión', () => {
    for (const rel of [
      'app/(app)/tarifas/quote-actions.ts',
      'app/(app)/contratos/actions.ts',
      'app/(app)/emails/actions.ts',
      'lib/email/pharmacy-invitation.ts',
    ]) {
      const source = readFileSync(path.join(root, rel), 'utf8');
      assert.match(source, /assert(CorporateEmailRecipients|PharmacyInviteRecipient)Allowed/);
    }
  });

  it('recuperación de contraseña y el transporte no consultan la lista de prueba', () => {
    for (const rel of [
      'lib/auth/password-recovery.ts',
      'app/(auth)/forgot-password/page.tsx',
      'lib/email/send.ts',
    ]) {
      const source = readFileSync(path.join(root, rel), 'utf8');
      assert.doesNotMatch(source, /FF_CORPORATE_EMAIL_TEST_RECIPIENTS/);
      assert.doesNotMatch(source, /assertCorporateEmailRecipientsAllowed/);
    }
  });
});
