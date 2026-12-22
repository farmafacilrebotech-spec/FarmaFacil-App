import assert from 'node:assert/strict';
import test from 'node:test';

import { isolatedCatalogConfigured } from './isolated-env.ts';
import { resolveCatalogTarget, STAGING_INTEGRATION_OPEN } from './catalog-target.ts';

const isolated = {
  FF_ISOLATED_CATALOG: '1',
  FF_ISOLATED_DATABASE_URL: 'postgres://app:secret@127.0.0.1:54540/farmafacil_cima_a1',
  FF_ISOLATED_SESSION_SECRET: 'x'.repeat(40),
} as NodeJS.ProcessEnv;

const prepared = {
  FF_CATALOG_TARGET_CONFIRM: 'preparado',
  FF_CATALOG_TARGET_SECRET: 'y'.repeat(40),
  FF_CATALOG_DATABASE_URL: 'postgres://app:secret@127.0.0.1:54540/farmafacil_cima_prep_20261206',
} as NodeJS.ProcessEnv;

test('el modo aislado no depende del puerto 3080 y sigue exigiendo la base histórica', () => {
  assert.equal(isolatedCatalogConfigured(isolated), true);
  assert.deepEqual(resolveCatalogTarget(isolated), {
    mode: 'isolated',
    databaseName: 'farmafacil_cima_a1',
  });
  assert.equal(resolveCatalogTarget({ ...isolated, PORT: '3090' })?.mode, 'isolated');
});

test('una base local preparada se acepta sin usar el nombre histórico', () => {
  assert.equal(isolatedCatalogConfigured(prepared), false);
  assert.deepEqual(resolveCatalogTarget(prepared), {
    mode: 'prepared-local',
    databaseName: 'farmafacil_cima_prep_20261206',
  });
  assert.equal(
    resolveCatalogTarget({
      ...prepared,
      FF_CATALOG_DATABASE_URL: 'postgres://app:secret@127.0.0.1:54540/farmafacil_cima_a1',
    }),
    null
  );
});

test('producción sigue cerrada y STAGING queda abierto con autorización', () => {
  assert.equal(STAGING_INTEGRATION_OPEN, true);
  assert.equal(
    resolveCatalogTarget({
      ...prepared,
      FF_CATALOG_DATABASE_URL:
        'postgres://app:secret@db.gsnohwsvjxpjfcsstnfd.supabase.co/postgres',
    }),
    null
  );
  const staging = {
    FF_CATALOG_TARGET: 'staging',
    FF_CATALOG_TARGET_CONFIRM: 'staging-autorizado',
    FF_CATALOG_ALLOW_STAGING: '1',
    FF_CATALOG_TARGET_SECRET: 'y'.repeat(40),
    FF_CATALOG_DATABASE_URL: 'postgres://app:secret@db.dazfdcjscnpfvhcyjddt.supabase.co/postgres',
  } as NodeJS.ProcessEnv;
  assert.equal(resolveCatalogTarget(staging)?.mode, 'staging');
  assert.equal(resolveCatalogTarget(staging, { stagingOpen: true })?.mode, 'staging');
  assert.equal(
    resolveCatalogTarget(
      {
        ...staging,
        FF_CATALOG_DATABASE_URL:
          'postgres://app:secret@db.gsnohwsvjxpjfcsstnfd.supabase.co/postgres',
      },
      { stagingOpen: true }
    ),
    null
  );
});
