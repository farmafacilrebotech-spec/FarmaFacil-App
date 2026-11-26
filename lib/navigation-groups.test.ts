import assert from 'node:assert/strict';
import test from 'node:test';

import { navGroupsForPlatformScope } from './navigation.ts';

test('el superadmin ve los grupos con ruta y no enlaces pendientes', () => {
  const groups = navGroupsForPlatformScope('superadmin');
  const labels = groups.flatMap((group) => group.items.map((item) => item.label));
  assert.deepEqual(
    groups.map((group) => group.label),
    [
      'Gestión general',
      'Productos y proveedores',
      'Gestión comercial',
      'Comunicación y análisis',
      'Sistema',
    ]
  );
  assert.equal(groups.every((group) => group.items.length > 0), true);
  assert.equal(labels.includes('Maestro de productos'), true);
  assert.equal(labels.includes('Centro de ayuda'), true);
  for (const absent of [
    'Taxonomía',
    'Facturación',
    'Tesorería',
    'Estadísticas',
    'Calendario de citas',
    'Historial de incidencias',
  ]) {
    assert.equal(labels.includes(absent), false, absent);
  }
});

test('soporte conserva solo farmacias, inventario y el centro de ayuda', () => {
  const groups = navGroupsForPlatformScope('support');
  const labels = groups.flatMap((group) => group.items.map((item) => item.label));
  assert.deepEqual(labels, ['Farmacias', 'Inventario de kioskos', 'Centro de ayuda']);
  assert.equal(groups.every((group) => group.items.length > 0), true);
});
