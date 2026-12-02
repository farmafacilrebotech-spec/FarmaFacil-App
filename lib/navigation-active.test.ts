import assert from 'node:assert/strict';
import test from 'node:test';

import { activePlatformHref, platformNavActive } from './navigation-active.ts';

const HREFS = ['/dashboard', '/farmacias', '/catalogo', '/proveedores', '/usuarios', '/configuracion', '/ayuda'];

test('el maestro sigue activo en enriquecimiento y Usuarios no', () => {
  assert.equal(activePlatformHref('/catalogo', HREFS), '/catalogo');
  assert.equal(activePlatformHref('/catalogo?seccion=enriquecimiento', HREFS), '/catalogo');
  assert.equal(activePlatformHref('/catalogo/taxonomia', HREFS), '/catalogo');
  assert.equal(platformNavActive('/catalogo?seccion=enriquecimiento', '/usuarios'), false);
  assert.equal(platformNavActive('/usuarios', '/catalogo'), false);
  assert.equal(activePlatformHref('/usuarios', HREFS), '/usuarios');
});
