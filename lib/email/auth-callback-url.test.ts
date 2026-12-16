import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  appEnvFromHostname,
  assertAuthLinkEnvMatch,
  buildInviteOpenUrl,
} from './auth-callback-url.ts';

describe('buildInviteOpenUrl', () => {
  it('sella app_env=staging y apunta al host STAGING', () => {
    const url = buildInviteOpenUrl({
      appBaseUrl: 'https://farmafacil-staging.vercel.app',
      hashedToken: 'tok',
      otpType: 'invite',
      nextPath: '/first-access',
      appEnv: 'staging',
    });
    const u = new URL(url);
    assert.equal(u.origin, 'https://farmafacil-staging.vercel.app');
    assert.equal(u.pathname, '/auth/invite-open');
    assert.equal(u.searchParams.get('app_env'), 'staging');
    assert.equal(u.searchParams.get('type'), 'invite');
  });

  it('no usa producción cuando se pide staging', () => {
    const url = buildInviteOpenUrl({
      appBaseUrl: 'https://farmafacil-staging.vercel.app',
      hashedToken: 'tok',
      otpType: 'invite',
      nextPath: '/first-access',
      appEnv: 'staging',
    });
    assert.equal(url.includes('app.farmafacil.solutions'), false);
  });
});

describe('assertAuthLinkEnvMatch', () => {
  it('bloquea token staging en host producción', () => {
    const r = assertAuthLinkEnvMatch({
      linkAppEnv: 'staging',
      hostAppEnv: 'production',
    });
    assert.equal(r.ok, false);
  });

  it('bloquea token producción en host staging', () => {
    const r = assertAuthLinkEnvMatch({
      linkAppEnv: 'production',
      hostAppEnv: 'staging',
    });
    assert.equal(r.ok, false);
  });

  it('permite coincidencia staging', () => {
    const r = assertAuthLinkEnvMatch({
      linkAppEnv: 'staging',
      hostAppEnv: 'staging',
    });
    assert.equal(r.ok, true);
  });
});

describe('appEnvFromHostname', () => {
  it('clasifica hosts', () => {
    assert.equal(
      appEnvFromHostname('farmafacil-staging.vercel.app'),
      'staging'
    );
    assert.equal(appEnvFromHostname('app.farmafacil.solutions'), 'production');
    assert.equal(
      appEnvFromHostname('farmafacil-xyz-preview.vercel.app'),
      'unknown'
    );
  });
});
