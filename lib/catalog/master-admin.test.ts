import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { isolatedCatalogConfigured } from './isolated-env.ts';
import { openIsolatedSession, sealIsolatedSession } from './isolated-session.ts';
import { imageAvailability } from './master-labels.ts';
import { hashStaffPassword, verifyStaffPassword } from './staff-password.ts';
import { storageAddsOnce } from './storage-measure.ts';

const env = {
  FF_ISOLATED_CATALOG: '1',
  FF_ISOLATED_DATABASE_URL: 'postgres://app:secret@127.0.0.1:54540/farmafacil_cima_a1',
  FF_ISOLATED_SESSION_SECRET: 'x'.repeat(40),
} as NodeJS.ProcessEnv;

test('el acceso local solo acepta la base aislada', () => {
  assert.equal(isolatedCatalogConfigured(env), true);
  assert.equal(
    isolatedCatalogConfigured({
      ...env,
      FF_ISOLATED_DATABASE_URL:
        'postgres://app:secret@db.dazfdcjscnpfvhcyjddt.supabase.co/postgres',
    }),
    false
  );
  assert.equal(
    isolatedCatalogConfigured({
      ...env,
      FF_ISOLATED_DATABASE_URL: 'postgres://app:secret@127.0.0.1:54322/farmafacil_cima_a1',
    }),
    false
  );
  assert.equal(isolatedCatalogConfigured({ ...env, FF_ISOLATED_CATALOG: '0' }), false);
});

test('la sesión no acepta un token alterado', async () => {
  const token = await sealIsolatedSession(
    { sub: '11111111-1111-4111-8111-111111111111', email: 'admin@farmafacil.local' },
    Date.now(),
    env
  );
  const opened = await openIsolatedSession(token, Date.now(), env);
  assert.equal(opened?.email, 'admin@farmafacil.local');
  const [body, signature] = token.split('.');
  const tampered = `${body.slice(0, -2)}aa.${signature}`;
  assert.equal(await openIsolatedSession(tampered, Date.now(), env), null);
});

test('la contraseña no coincide con otra distinta', () => {
  const stored = hashStaffPassword('correcta-local');
  assert.equal(verifyStaffPassword('correcta-local', stored), true);
  assert.equal(verifyStaffPassword('otra', stored), false);
});

test('el almacenamiento no suma dos veces índices ni auxiliar', () => {
  assert.equal(
    storageAddsOnce({
      databaseBytes: 441_678_871,
      heapBytes: 300_000_000,
      auxiliaryBytes: 80_000_000,
      indexBytes: 52_005_120,
      catalogBytes: 432_005_120,
    }),
    null
  );
  assert.equal(
    storageAddsOnce({
      databaseBytes: 421_000_000,
      heapBytes: 300_000_000,
      auxiliaryBytes: 80_000_000,
      indexBytes: 52_000_000,
      catalogBytes: 432_000_000,
    }),
    'catalog_larger_than_database'
  );
});

test('una foto disponible no queda autorizada para publicación', () => {
  assert.equal(imageAvailability({ hasPhoto: true, photoAuthorized: false }), 'pending');
  assert.equal(imageAvailability({ hasPhoto: false, photoAuthorized: false }), 'none');
});

test('la pantalla no incrusta imágenes oficiales', () => {
  const image = readFileSync('components/catalogo/master/image-status.tsx', 'utf8');
  const sheet = readFileSync('app/(app)/catalogo/referencias/[id]/page.tsx', 'utf8');
  assert.equal(image.includes('<img'), false);
  assert.equal(image.includes('next/image'), false);
  assert.equal(sheet.includes('<img'), false);
  assert.equal(sheet.includes('payload'), false);
});

test('las consultas del maestro no cruzan payloads con las tablas del sistema', () => {
  const sql = readFileSync('supabase/migrations/166_catalog_master_admin_v1.sql', 'utf8');
  assert.match(readFileSync('supabase/prepared/catalog-master/originales/111_catalog_master_admin_v1.sql', 'utf8'), /cima_master_refuses_shared_database/);
  assert.match(sql, /catalog_staging_requires_explicit_authorization/);
  assert.match(sql, /catalog_staging_database_mismatch/);
  assert.doesNotMatch(sql, /ff_catalog_source_payloads\s*,\s*pg_class/i);
  assert.doesNotMatch(sql, /set\s+enabled\s*=\s*true/i);
  assert.doesNotMatch(sql, /ff_catalog_source_payloads\.payload/);
  assert.match(sql, /bytes-once/);
  assert.match(sql, /photosAuthorized/);
  const storage = sql.slice(sql.indexOf('function public.ff_catalog_storage_bytes'));
  assert.doesNotMatch(storage.slice(0, 1800), /from\s+public\.ff_catalog_source_payloads\s*,/i);
});

test('el formato español no agrupa identificadores y separa la fecha de la hora', async () => {
  const { formatSpanishDate, formatSpanishNumber } = await import('./master-format.ts');
  const { imageAvailabilityLabel } = await import('./master-labels.ts');
  assert.equal(formatSpanishNumber(1627), '1.627');
  assert.equal(formatSpanishNumber(42096), '42.096');
  assert.equal(formatSpanishDate('2026-11-25', 'date'), '25/11/2026');
  assert.match(formatSpanishDate('2026-11-25T16:29:00.000Z', 'datetime'), /^25\/11\/2026 \d{2}:\d{2}$/);
  assert.equal(
    imageAvailabilityLabel('pending'),
    'Imagen disponible. Derechos de reutilización pendientes de verificar.'
  );
  const sortSql = readFileSync('supabase/migrations/168_catalog_master_sort_v1.sql', 'utf8');
  assert.match(readFileSync('supabase/prepared/catalog-master/originales/113_catalog_master_sort_v1.sql', 'utf8'), /cima_sort_refuses_shared_database/);
  assert.match(sortSql, /catalog_staging_requires_explicit_authorization/);
  assert.match(sortSql, /catalog_staging_database_mismatch/);
  assert.match(sortSql, /otcAuthorizedCommercialized/);
  assert.doesNotMatch(sortSql, /set\s+enabled\s*=\s*true/i);
  assert.match(sortSql, /when 'nombre' then 'display_name'/);
  const screen = readFileSync('components/catalogo/master/master-screen.tsx', 'utf8');
  assert.match(screen, /SortableHeader/);
  assert.doesNotMatch(screen, /pendiente de autorización/);
  const navigation = readFileSync('lib/navigation.ts', 'utf8');
  assert.doesNotMatch(navigation, /label: 'Taxonomía'/);
  assert.match(readFileSync('app/(app)/catalogo/taxonomia/page.tsx', 'utf8'), /seccion=taxonomia/);
});
