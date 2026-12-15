import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import {
  CANONICAL_PRODUCTION_APP_URL,
  STAGING_APP_URL,
  getAppBaseUrl,
  isEphemeralDeployHost,
  isStableStagingAppHost,
  isStagingAppEnv,
  authAppEnvLabel,
} from './app-url.ts';

describe('isEphemeralDeployHost', () => {
  it('detects vercel and netlify previews', () => {
    assert.equal(isEphemeralDeployHost('farmafacil-app.vercel.app'), true);
    assert.equal(
      isEphemeralDeployHost(
        'farmafacil-1d33el7gx-pilars-projects-4b376277.vercel.app'
      ),
      true
    );
    assert.equal(isEphemeralDeployHost('something.netlify.app'), true);
  });

  it('allows the canonical custom domain', () => {
    assert.equal(isEphemeralDeployHost('app.farmafacil.solutions'), false);
  });
});

describe('isStableStagingAppHost', () => {
  it('acepta farmafacil-staging y staging.farmafacil.solutions', () => {
    assert.equal(
      isStableStagingAppHost('farmafacil-staging.vercel.app'),
      true
    );
    assert.equal(isStableStagingAppHost('staging.farmafacil.solutions'), true);
  });

  it('rechaza previews efímeros', () => {
    assert.equal(
      isStableStagingAppHost(
        'farmafacil-staging-ii0klmhho-pilars-projects-4b376277.vercel.app'
      ),
      false
    );
  });
});

describe('getAppBaseUrl', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevPublic = process.env.NEXT_PUBLIC_APP_URL;
  const prevApp = process.env.APP_URL;
  const prevFf = process.env.FF_APP_ENV;
  const prevNextEnv = process.env.NEXT_PUBLIC_APP_ENV;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.APP_URL;
    delete process.env.FF_APP_ENV;
    delete process.env.NEXT_PUBLIC_APP_ENV;
  });

  afterEach(() => {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevPublic === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = prevPublic;
    if (prevApp === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevApp;
    if (prevFf === undefined) delete process.env.FF_APP_ENV;
    else process.env.FF_APP_ENV = prevFf;
    if (prevNextEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
    else process.env.NEXT_PUBLIC_APP_ENV = prevNextEnv;
  });

  it('uses canonical when production env is a random Vercel preview', () => {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_APP_URL = 'https://farmafacil-app.vercel.app';
    assert.equal(getAppBaseUrl(), CANONICAL_PRODUCTION_APP_URL);
  });

  it('keeps canonical custom domain in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_APP_URL = 'https://app.farmafacil.solutions';
    assert.equal(getAppBaseUrl(), 'https://app.farmafacil.solutions');
  });

  it('STAGING: conserva farmafacil-staging aunque NODE_ENV=production', () => {
    process.env.NODE_ENV = 'production';
    process.env.FF_APP_ENV = 'staging';
    process.env.NEXT_PUBLIC_APP_URL =
      'https://farmafacil-staging.vercel.app';
    assert.equal(getAppBaseUrl(), 'https://farmafacil-staging.vercel.app');
    assert.equal(authAppEnvLabel(), 'staging');
    assert.equal(isStagingAppEnv(), true);
  });

  it('STAGING: fallback a URL estable si falta NEXT_PUBLIC_APP_URL', () => {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_APP_ENV = 'staging';
    assert.equal(getAppBaseUrl(), STAGING_APP_URL);
  });

  it('no reescribe host STAGING a producción aunque falte el flag', () => {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_APP_URL =
      'https://farmafacil-staging.vercel.app';
    assert.equal(getAppBaseUrl(), 'https://farmafacil-staging.vercel.app');
  });

  it('falls back to canonical when production URL is missing', () => {
    process.env.NODE_ENV = 'production';
    assert.equal(getAppBaseUrl(), CANONICAL_PRODUCTION_APP_URL);
  });

  it('rejects localhost in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
    assert.equal(getAppBaseUrl(), null);
  });

  it('allows localhost in development', () => {
    process.env.NODE_ENV = 'development';
    assert.equal(getAppBaseUrl(), 'http://localhost:3000');
  });
});
