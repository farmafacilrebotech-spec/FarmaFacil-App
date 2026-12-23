export type OrderAssignmentMember = {
  profileId: string;
  displayName: string;
  roleKey: string;
};

export type OrderAssignmentEvent = {
  id: string;
  action: 'claim' | 'handover' | 'reassign' | 'assign' | 'unassign';
  fromName: string | null;
  toName: string | null;
  actorName: string;
  createdAt: string;
};

export function sortAssignmentMembers(
  members: OrderAssignmentMember[]
): OrderAssignmentMember[] {
  return [...members].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'es', { sensitivity: 'base' })
  );
}

export function assignmentOperationLabel(event: OrderAssignmentEvent): string {
  if (event.action === 'unassign') return 'Dejar sin asignar';
  if (event.fromName) return 'Cambio de responsable';
  return 'Asignación';
}

export function assignmentEventLines(event: OrderAssignmentEvent): string[] {
  const assigned =
    event.action === 'unassign' || !event.toName ? 'Sin asignar' : event.toName;
  const lines = [
    `Cuenta autenticada: ${event.actorName}`,
    `Tipo de operación: ${assignmentOperationLabel(event)}`,
    `Nuevo responsable: ${assigned}`,
  ];
  if (event.fromName) {
    lines.push(`Responsable anterior: ${event.fromName}`);
  }
  if (event.createdAt) {
    lines.push(`Fecha y hora: ${new Date(event.createdAt).toLocaleString('es-ES')}`);
  }
  return lines;
}

export function canMutateAssignedOrder(input: {
  canManage: boolean;
  canSupervise?: boolean;
  actorId?: string;
  assignedTo?: string | null;
}): boolean {
  return input.canManage;
}

export function roleCanSuperviseOrders(roleKey: string | null | undefined) {
  return (
    roleKey === 'PHARMACY_OWNER' ||
    roleKey === 'PHARMACY_ADMIN' ||
    roleKey === 'PHARMACIST'
  );
}
