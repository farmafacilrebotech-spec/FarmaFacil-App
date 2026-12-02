/**
 * npm run test:kiosk-home
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pharmacyEntrypointPath } from './entrypoint-path.ts';
import { pharmacyEntrypointPublicUrl } from './entrypoint-url.ts';
import { STAGING_PUBLIC_APP_URL } from '../auth/public-facing-app-url.ts';

describe('pharmacyEntrypointPath', () => {
  it('builds /e/{public_id} lowercase path', () => {
    assert.equal(pharmacyEntrypointPath('ff-demo-001'), '/e/ff-demo-001');
    assert.equal(pharmacyEntrypointPath('FF-Demo-001'), '/e/ff-demo-001');
  });
});

describe('pharmacyEntrypointPublicUrl staging isolation', () => {
  it('no apunta a producción cuando FF_APP_ENV=staging', () => {
    const prevFf = process.env.FF_APP_ENV;
    const prevNode = process.env.NODE_ENV;
    const prevPub = process.env.NEXT_PUBLIC_APP_URL;
    try {
      process.env.FF_APP_ENV = 'staging';
      process.env.NODE_ENV = 'production';
      process.env.NEXT_PUBLIC_APP_URL = STAGING_PUBLIC_APP_URL;
      const url = pharmacyEntrypointPublicUrl('2mo6cq0yjss6ratr');
      assert.equal(
        url,
        `${STAGING_PUBLIC_APP_URL}/e/2mo6cq0yjss6ratr`
      );
      assert.equal(/app\.farmafacil\.solutions/.test(url), false);
    } finally {
      if (prevFf === undefined) delete process.env.FF_APP_ENV;
      else process.env.FF_APP_ENV = prevFf;
      process.env.NODE_ENV = prevNode;
      if (prevPub === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = prevPub;
    }
  });
});
