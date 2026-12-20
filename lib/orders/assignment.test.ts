import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  canMutateAssignedOrder,
  roleCanSuperviseOrders,
} from './assignment-policy.ts';

describe('canMutateAssignedOrder', () => {
  it('bloquea a quien no gestiona pedidos', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: false,
        canSupervise: false,
        actorId: 'staff',
        assignedTo: null,
      }),
      false
    );
  });

  it('permite gestionar un pedido sin asignar', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: true,
        canSupervise: false,
        actorId: 'staff',
        assignedTo: null,
      }),
      true
    );
  });

  it('solo el responsable empleado modifica un pedido asignado', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: true,
        canSupervise: false,
        actorId: 'staff-a',
        assignedTo: 'staff-a',
      }),
      true
    );
    assert.equal(
      canMutateAssignedOrder({
        canManage: true,
        canSupervise: false,
        actorId: 'staff-b',
        assignedTo: 'staff-a',
      }),
      false
    );
  });

  it('la supervisión puede modificar un pedido asignado a otra persona', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: true,
        canSupervise: true,
        actorId: 'pharmacist',
        assignedTo: 'staff-a',
      }),
      true
    );
  });
});

describe('roleCanSuperviseOrders', () => {
  it('autoriza owner, admin y farmacéutico', () => {
    assert.equal(roleCanSuperviseOrders('PHARMACY_OWNER'), true);
    assert.equal(roleCanSuperviseOrders('PHARMACY_ADMIN'), true);
    assert.equal(roleCanSuperviseOrders('PHARMACIST'), true);
    assert.equal(roleCanSuperviseOrders('STAFF'), false);
  });
});
