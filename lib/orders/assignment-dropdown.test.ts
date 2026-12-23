import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const panel = readFileSync(
  fileURLToPath(
    new URL(
      '../../components/pharmacy-tenant/pharmacy-orders-panel.tsx',
      import.meta.url
    )
  ),
  'utf8'
);
const migration = readFileSync(
  fileURLToPath(
    new URL(
      '../../supabase/migrations/190_order_assign_by_name_v1.sql',
      import.meta.url
    )
  ),
  'utf8'
);

describe('B45 desplegable Asignar a', () => {
  it('el panel no usa Yo, A mí ni Me encargo', () => {
    assert.equal(panel.includes('Me encargo'), false);
    assert.equal(panel.includes('A mí'), false);
    assert.equal(panel.includes('>Yo<'), false);
    assert.match(panel, /Asignar a/);
    assert.match(panel, /Sin asignar/);
  });

  it('la migración asigna por perfil elegido y registra actor, asignado y anterior', () => {
    assert.match(migration, /ff_assign_pharmacy_order_v1/);
    assert.match(migration, /p_to_profile_id/);
    assert.match(migration, /actor_profile_id/);
    assert.match(migration, /from_profile_id/);
    assert.match(migration, /to_profile_id/);
    assert.equal(migration.includes('Me encargo'), false);
    assert.match(migration, /assigned_by = CASE WHEN p_to_profile_id IS NULL THEN NULL ELSE v_uid END/);
    assert.match(migration, /first_name/);
    assert.match(migration, /last_name/);
    assert.match(migration, /p\.email/);
    assert.match(migration, /conflict/);
    assert.match(migration, /p_enforce_expected/);
    assert.equal(migration.includes('Este pedido está asignado a otra persona.'), false);
  });
});
