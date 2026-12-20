export type OrderAssignmentMember = {
  profileId: string;
  displayName: string;
  roleKey: string;
};

export type OrderAssignmentEvent = {
  id: string;
  action: 'claim' | 'handover' | 'reassign';
  fromName: string | null;
  toName: string | null;
  actorName: string;
  createdAt: string;
};

export function canMutateAssignedOrder(input: {
  canManage: boolean;
  canSupervise: boolean;
  actorId: string;
  assignedTo: string | null | undefined;
}): boolean {
  if (!input.canManage) return false;
  if (!input.assignedTo) return true;
  if (input.assignedTo === input.actorId) return true;
  return input.canSupervise;
}

export function roleCanSuperviseOrders(roleKey: string | null | undefined) {
  return (
    roleKey === 'PHARMACY_OWNER' ||
    roleKey === 'PHARMACY_ADMIN' ||
    roleKey === 'PHARMACIST'
  );
}
