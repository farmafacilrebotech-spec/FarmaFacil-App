import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CUSTOMER_AUTH_EMAIL_SUBJECTS,
  buildCustomerConfirmSignupEmailHtml,
  buildCustomerResetPasswordEmailHtml,
} from './customer-auth-templates.ts';

describe('customer-auth-templates', () => {
  it('confirmación en castellano con CTA y ConfirmationURL', () => {
    const html = buildCustomerConfirmSignupEmailHtml({ staging: true });
    assert.match(html, /Confirma tu cuenta/);
    assert.match(html, /Confirmar correo/);
    assert.match(html, /\{\{\s*\.ConfirmationURL\s*\}\}/);
    assert.match(html, /FarmaFácil/);
    assert.match(html, /STAGING/);
    assert.ok(!/Confirm your signup/i.test(html));
  });

  it('recuperación en castellano', () => {
    const html = buildCustomerResetPasswordEmailHtml();
    assert.match(html, /Restablece tu contraseña/);
    assert.match(html, /Elegir nueva contraseña/);
    assert.match(
      CUSTOMER_AUTH_EMAIL_SUBJECTS.confirmSignup,
      /Confirma tu cuenta/
    );
  });
});
