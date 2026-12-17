import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CUSTOMER_AUTH_EMAIL_SUBJECTS,
  buildCustomerConfirmSignupEmailHtml,
  buildCustomerEmailChangeEmailHtml,
  buildCustomerReauthenticationEmailHtml,
  buildCustomerResetPasswordEmailHtml,
  listCustomerAuthEmailTemplates,
} from './customer-auth-templates.ts';

const ENGLISH_DEFAULT =
  /Confirm your (signup|email)|Reset [Yy]our [Pp]assword|Change [Ee]mail [Aa]ddress|Confirm [Rr]eauthentication|Follow this link|Click here to reset/i;

function anchorTexts(html: string): string[] {
  return [...html.matchAll(/<a\b[^>]*>([^<]*)<\/a>/g)].map((match) =>
    match[1].trim()
  );
}

describe('customer-auth-templates', () => {
  it('la confirmación recupera el texto del 15/12 y la maqueta de la invitación', () => {
    const html = buildCustomerConfirmSignupEmailHtml();
    assert.equal(
      CUSTOMER_AUTH_EMAIL_SUBJECTS.confirmSignup,
      'Confirma tu cuenta FarmaFácil'
    );
    assert.match(html, /Confirma tu cuenta/);
    assert.match(html, /Confirmar correo/);
    assert.match(html, /farmafacil-mark\.png/);
    assert.match(html, /#111827/);
    assert.match(html, /#2EC4C7/);
    assert.match(html, /padding:28px 32px/);
    assert.match(html, /padding:32px 32px 8px 32px/);
    assert.match(html, />enlace de confirmación</);
    assert.deepEqual(anchorTexts(html), ['Confirmar correo', 'enlace de confirmación']);
    assert.ok(anchorTexts(html).every((text) => !text.includes('http') && !text.includes('{{')));
    assert.equal(ENGLISH_DEFAULT.test(html), false);
  });

  it('recuperación y cambio de correo enlazan sin mostrar la URL', () => {
    const recovery = buildCustomerResetPasswordEmailHtml();
    const change = buildCustomerEmailChangeEmailHtml();

    assert.match(recovery, /Elegir nueva contraseña/);
    assert.match(recovery, /href="\{\{ \.ConfirmationURL \}\}"/);
    assert.match(change, /\{\{\s*\.Email\s*\}\}/);
    assert.match(change, /\{\{\s*\.NewEmail\s*\}\}/);
    for (const html of [recovery, change]) {
      assert.ok(
        anchorTexts(html).every((text) => !text.includes('http') && !text.includes('{{'))
      );
      assert.equal(ENGLISH_DEFAULT.test(html), false);
    }
  });

  it('la reautenticación muestra el código y no un enlace', () => {
    const html = buildCustomerReauthenticationEmailHtml();
    assert.match(html, /\{\{\s*\.Token\s*\}\}/);
    assert.equal(html.includes('.ConfirmationURL'), false);
    assert.equal(html.includes('href='), false);
  });

  it('STAGING añade el aviso y no cambia el enlace', () => {
    const html = buildCustomerConfirmSignupEmailHtml({ staging: true });
    assert.match(html, /CORREO DE PRUEBAS \(STAGING\)/);
    assert.match(html, /href="\{\{ \.ConfirmationURL \}\}"/);
    assert.equal(
      CUSTOMER_AUTH_EMAIL_SUBJECTS.confirmSignupStaging,
      '[PRUEBA STAGING] Confirma tu cuenta FarmaFácil'
    );
  });

  it('hay una plantilla por cada correo de Auth', () => {
    const ids = listCustomerAuthEmailTemplates().map((item) => item.id);
    assert.deepEqual(ids, [
      'confirm_signup',
      'recovery',
      'email_change',
      'reauthentication',
    ]);
  });
});
