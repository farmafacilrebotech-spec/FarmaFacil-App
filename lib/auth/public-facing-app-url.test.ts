import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  STAGING_PUBLIC_APP_URL,
  isStagingPublicFacingEnv,
  publicFacingAppBaseUrl,
} from './public-facing-app-url.ts';
import { CANONICAL_PRODUCTION_APP_URL } from './app-url.ts';

describe('publicFacingAppBaseUrl', () => {
  it('con FF_APP_ENV=staging usa host staging (no producción)', () => {
    assert.equal(
      publicFacingAppBaseUrl({
        FF_APP_ENV: 'staging',
        NODE_ENV: 'production',
        NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
      }),
      STAGING_PUBLIC_APP_URL
    );
  });

  it('detecta staging por URL aunque FF_APP_ENV falte', () => {
    assert.equal(
      isStagingPublicFacingEnv({
        NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
      }),
      true
    );
    assert.equal(
      publicFacingAppBaseUrl({
        NODE_ENV: 'production',
        NEXT_PUBLIC_APP_URL: 'https://farmafacil-staging.vercel.app',
      }),
      STAGING_PUBLIC_APP_URL
    );
  });

  it('en producción canónica no usa vercel.app', () => {
    const prevNode = process.env.NODE_ENV;
    const prevFf = process.env.FF_APP_ENV;
    const prevPub = process.env.NEXT_PUBLIC_APP_URL;
    const prevApp = process.env.APP_URL;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.FF_APP_ENV;
      process.env.NEXT_PUBLIC_APP_URL = 'https://app.farmafacil.solutions';
      delete process.env.APP_URL;
      assert.equal(publicFacingAppBaseUrl(), CANONICAL_PRODUCTION_APP_URL);
    } finally {
      process.env.NODE_ENV = prevNode;
      if (prevFf === undefined) delete process.env.FF_APP_ENV;
      else process.env.FF_APP_ENV = prevFf;
      if (prevPub === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = prevPub;
      if (prevApp === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = prevApp;
    }
  });
});
