import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildPasswordRecoveryOpenUrl,
  isMissingAuthUserError,
} from './password-recovery-link.ts';

describe('buildPasswordRecoveryOpenUrl', () => {
  it('apunta a recovery-open con token_hash y no consume en el GET del correo', () => {
    const url = buildPasswordRecoveryOpenUrl({
      appBaseUrl: 'https://app.farmafacil.solutions',
      hashedToken: 'abc123',
      appEnv: 'production',
      nextPath: '/e/0iemlbzgbn08s0vy/cuenta',
    });
    const u = new URL(url);
    assert.equal(u.pathname, '/auth/recovery-open');
    assert.equal(u.searchParams.get('token_hash'), 'abc123');
    assert.equal(u.searchParams.get('type'), 'recovery');
    assert.equal(u.searchParams.get('app_env'), 'production');
    assert.equal(u.searchParams.get('next'), '/e/0iemlbzgbn08s0vy/cuenta');
  });

  it('omite next externo', () => {
    const url = buildPasswordRecoveryOpenUrl({
      appBaseUrl: 'https://app.farmafacil.solutions/',
      hashedToken: 'abc123',
      nextPath: 'https://evil.example',
    });
    assert.equal(new URL(url).searchParams.get('next'), null);
  });
});

describe('isMissingAuthUserError', () => {
  it('detecta usuario inexistente para no enumerar cuentas', () => {
    assert.equal(isMissingAuthUserError('User not found'), true);
    assert.equal(isMissingAuthUserError('smtp down'), false);
  });
});
