import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  assignmentEventLines,
  canMutateAssignedOrder,
  roleCanSuperviseOrders,
  sortAssignmentMembers,
} from './assignment-policy.ts';

describe('canMutateAssignedOrder', () => {
  it('bloquea a quien no gestiona pedidos', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: false,
        assignedTo: 'staff-a',
      }),
      false
    );
  });

  it('permite gestionar un pedido sin asignar', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: true,
        assignedTo: null,
      }),
      true
    );
  });

  it('permite gestionar un pedido asignado a otra persona', () => {
    assert.equal(
      canMutateAssignedOrder({
        canManage: true,
        actorId: 'staff-b',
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

describe('desplegable Asignar a', () => {
  it('ordena por nombre e incluye a todos los trabajadores autorizados', () => {
    const sorted = sortAssignmentMembers([
      { profileId: '2', displayName: 'Luis Pérez', roleKey: 'STAFF' },
      { profileId: '1', displayName: 'Ana García', roleKey: 'PHARMACIST' },
      { profileId: '3', displayName: 'Marta Ruiz', roleKey: 'STAFF' },
    ]);
    assert.deepEqual(
      sorted.map((member) => member.displayName),
      ['Ana García', 'Luis Pérez', 'Marta Ruiz']
    );
  });

  it('el historial separa cuenta, operación, nuevo, anterior y fecha', () => {
    const lines = assignmentEventLines({
      id: 'evt-1',
      action: 'assign',
      fromName: 'Luis Pérez',
      toName: 'Ana García',
      actorName: 'Marta Ruiz',
      createdAt: '2026-12-23T10:00:00.000Z',
    });
    assert.equal(lines[0], 'Cuenta autenticada: Marta Ruiz');
    assert.equal(lines[1], 'Tipo de operación: Cambio de responsable');
    assert.equal(lines[2], 'Nuevo responsable: Ana García');
    assert.equal(lines[3], 'Responsable anterior: Luis Pérez');
    assert.match(lines[4] ?? '', /^Fecha y hora: /);
  });

  it('al dejar sin asignar registra la cuenta y el responsable anterior', () => {
    const lines = assignmentEventLines({
      id: 'evt-2',
      action: 'unassign',
      fromName: 'Ana García',
      toName: null,
      actorName: 'Luis Pérez',
      createdAt: '2026-12-23T11:00:00.000Z',
    });
    assert.equal(lines[0], 'Cuenta autenticada: Luis Pérez');
    assert.equal(lines[1], 'Tipo de operación: Dejar sin asignar');
    assert.equal(lines[2], 'Nuevo responsable: Sin asignar');
    assert.equal(lines[3], 'Responsable anterior: Ana García');
    assert.match(lines[4] ?? '', /^Fecha y hora: /);
  });
});
