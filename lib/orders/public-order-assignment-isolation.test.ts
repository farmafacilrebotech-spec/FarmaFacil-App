import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const publicView = readFileSync(
  fileURLToPath(new URL('./public-order-view.ts', import.meta.url)),
  'utf8'
);
const migration = readFileSync(
  fileURLToPath(
    new URL(
      '../../supabase/migrations/158_staff_orders_manage_and_assignment_v1.sql',
      import.meta.url
    )
  ),
  'utf8'
);
const hideAssignment = readFileSync(
  fileURLToPath(
    new URL(
      '../../supabase/migrations/159_hide_order_assignment_from_customers_v1.sql',
      import.meta.url
    )
  ),
  'utf8'
);
const orderQueries = readFileSync(
  fileURLToPath(new URL('./queries.ts', import.meta.url)),
  'utf8'
);

describe('B45 aislamiento cliente', () => {
  it('la vista pública no incluye responsable ni asignación', () => {
    assert.equal(publicView.includes('assigned_to'), false);
    assert.equal(publicView.includes('assignee'), false);
    assert.equal(publicView.includes('Me encargo'), false);
  });

  it('P05 concede orders.manage a STAFF y no abre catálogo ni usuarios', () => {
    assert.match(migration, /r\.key = 'STAFF'/);
    assert.match(migration, /p\.key = 'orders\.manage'/);
    assert.equal(migration.includes("p.key = 'catalog.manage'"), false);
    assert.equal(migration.includes("p.key = 'catalog.stock.update'"), false);
    assert.equal(migration.includes("p.key = 'memberships.manage'"), false);
    assert.equal(migration.includes("p.key = 'kiosk.devices.manage'"), false);
    assert.equal(migration.includes("p.key = 'settings.update'"), false);
  });

  it('el cliente autenticado no recibe SELECT de las columnas de asignación', () => {
    assert.match(hideAssignment, /REVOKE SELECT ON TABLE public\.pharmacy_orders FROM authenticated/);
    assert.match(hideAssignment, /assigned_to/);
    assert.equal(hideAssignment.includes('GRANT SELECT (\n  assigned_to'), false);
    assert.equal(orderQueries.includes('ORDER_SELECT_ASSIGN'), false);
  });
});
