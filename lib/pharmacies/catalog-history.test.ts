import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  canViewCatalogHistory,
  catalogHistoryActorLine,
  catalogHistoryImportStatusLabel,
  catalogHistoryOperationLabel,
  catalogHistoryOriginLabel,
  catalogHistoryPrimaryChange,
  catalogHistoryVisibleImportCounters,
  formatCatalogHistoryFieldValue,
  mapCatalogHistoryListItem,
} from './catalog-history.ts';

describe('catalog history presentation', () => {
  it('solo manage consulta el historial', () => {
    assert.equal(canViewCatalogHistory('manage'), true);
    assert.equal(canViewCatalogHistory('stock'), false);
    assert.equal(canViewCatalogHistory('read'), false);
  });

  it('traduce estados de importación', () => {
    assert.equal(catalogHistoryImportStatusLabel('completed'), 'Completada');
    assert.equal(catalogHistoryImportStatusLabel('pending'), 'Pendiente');
    assert.equal(catalogHistoryImportStatusLabel('processing'), 'En proceso');
    assert.equal(catalogHistoryImportStatusLabel('running'), 'En proceso');
    assert.equal(catalogHistoryImportStatusLabel('failed'), 'Fallida');
    assert.equal(catalogHistoryImportStatusLabel('reverted'), 'Revertida');
    assert.equal(
      catalogHistoryImportStatusLabel('partially_reverted'),
      'Revertida parcialmente'
    );
  });

  it('formatea precio y disponibilidad en castellano', () => {
    assert.match(formatCatalogHistoryFieldValue('price', '4.5'), /4,50/);
    assert.equal(
      formatCatalogHistoryFieldValue('availability_status', 'on_request'),
      'Disponible bajo pedido'
    );
    assert.equal(formatCatalogHistoryFieldValue('is_active', 'false'), 'Archivado');
  });

  it('agrupa varios campos en un solo evento visual', () => {
    const item = mapCatalogHistoryListItem({
      row_kind: 'product',
      row_id: 'e1',
      occurred_at: '2026-12-19T19:15:00.000Z',
      actor_display_name: 'Ana',
      actor_role_key: 'PHARMACY_OWNER',
      product_name: 'Champú',
      operation_type: 'update',
      origin: 'manual',
      field_count: 2,
      fields: [
        { field_key: 'price', old_value: '4.25', new_value: '4.50' },
        { field_key: 'stock', old_value: '5', new_value: '12' },
      ],
    });
    const change = catalogHistoryPrimaryChange(item);
    assert.equal(change.typeLabel, 'Modificación');
    assert.equal(change.before, '—');
    assert.equal(change.after, '2 campos');
    assert.equal(
      catalogHistoryActorLine(item.actorDisplayName, item.actorRoleKey),
      'Ana · Propietario'
    );
  });

  it('no inventa contadores ausentes', () => {
    const counters = catalogHistoryVisibleImportCounters({
      created: 3,
      updated: 1,
    });
    assert.deepEqual(
      counters.map((c) => c.key),
      ['created', 'updated']
    );
  });

  it('etiquetas de operación y origen', () => {
    assert.equal(catalogHistoryOperationLabel('create'), 'Alta');
    assert.equal(catalogHistoryOperationLabel('archive'), 'Archivado');
    assert.equal(catalogHistoryOperationLabel('restore'), 'Reactivación');
    assert.equal(catalogHistoryOriginLabel('revert'), 'Reversión');
  });
});
