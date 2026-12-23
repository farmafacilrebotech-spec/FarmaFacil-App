import { createClient } from '@/lib/supabase/server';
import { requireOrdersManage, requireOrdersView } from '@/lib/orders/authz';
import {
  type OrderAssignmentEvent,
  type OrderAssignmentMember,
} from '@/lib/orders/assignment-policy';
import { parseRpcPayload } from '@/lib/orders/parse-rpc-payload';

export type { OrderAssignmentEvent, OrderAssignmentMember };
export {
  canMutateAssignedOrder,
  roleCanSuperviseOrders,
} from '@/lib/orders/assignment-policy';

export type OrderAssignmentSnapshot = {
  assignedTo: string | null;
  assignedAt: string | null;
  assignedBy: string | null;
  assigneeName: string | null;
};

type AssignmentRpcResult =
  | { ok: true; unchanged?: boolean; assignment: OrderAssignmentSnapshot }
  | { ok: false; error: string; code?: string };

const ERRORS: Record<string, string> = {
  unauthenticated: 'Debes iniciar sesión.',
  forbidden: 'No tienes permiso para esta acción sobre el pedido.',
  not_found: 'Pedido no encontrado.',
  invalid_request: 'No se ha podido completar la asignación.',
  invalid_assignee: 'Esa persona no puede gestionar pedidos de esta farmacia.',
  already_assigned: 'Otro compañero se ha encargado ya de este pedido.',
  conflict:
    'La asignación ha cambiado. Actualiza el pedido antes de volver a asignarlo.',
};

function snapshotFromPayload(
  payload: Record<string, unknown>
): OrderAssignmentSnapshot {
  return {
    assignedTo:
      typeof payload.assigned_to === 'string' ? payload.assigned_to : null,
    assignedAt:
      typeof payload.assigned_at === 'string' ? payload.assigned_at : null,
    assignedBy:
      typeof payload.assigned_by === 'string' ? payload.assigned_by : null,
    assigneeName:
      typeof payload.assignee_name === 'string' ? payload.assignee_name : null,
  };
}

function fail(payload: Record<string, unknown> | null, fallback: string) {
  const status = typeof payload?.status === 'string' ? payload.status : '';
  return {
    ok: false as const,
    error: ERRORS[status] ?? fallback,
    code: status || undefined,
  };
}

export async function assignPharmacyOrder(input: {
  pharmacyId: string;
  orderId: string;
  toProfileId: string | null;
  expectedAssignedTo: string | null;
}): Promise<AssignmentRpcResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_assign_pharmacy_order_v1', {
    p_pharmacy_id: input.pharmacyId,
    p_order_id: input.orderId,
    p_to_profile_id: input.toProfileId,
    p_expected_assigned_to: input.expectedAssignedTo,
    p_enforce_expected: true,
  });
  if (error) {
    console.error('[orders] assign', error.message);
    return { ok: false, error: 'No se ha podido asignar el pedido.' };
  }
  const payload = parseRpcPayload(data);
  if (payload?.status !== 'ok') {
    return fail(payload, 'No se ha podido asignar el pedido.');
  }
  return {
    ok: true,
    unchanged: payload.unchanged === true,
    assignment: snapshotFromPayload(payload),
  };
}

export async function claimPharmacyOrder(input: {
  pharmacyId: string;
  orderId: string;
}): Promise<AssignmentRpcResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_claim_pharmacy_order_v1', {
    p_pharmacy_id: input.pharmacyId,
    p_order_id: input.orderId,
  });
  if (error) {
    console.error('[orders] claim', error.message);
    return { ok: false, error: 'No se ha podido encargar el pedido.' };
  }
  const payload = parseRpcPayload(data);
  if (payload?.status !== 'ok') {
    return fail(payload, 'No se ha podido encargar el pedido.');
  }
  return {
    ok: true,
    unchanged: payload.unchanged === true,
    assignment: snapshotFromPayload(payload),
  };
}

export async function handoverPharmacyOrder(input: {
  pharmacyId: string;
  orderId: string;
  toProfileId: string;
}): Promise<AssignmentRpcResult> {
  const auth = await requireOrdersManage(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_handover_pharmacy_order_v1', {
    p_pharmacy_id: input.pharmacyId,
    p_order_id: input.orderId,
    p_to_profile_id: input.toProfileId,
  });
  if (error) {
    console.error('[orders] handover', error.message);
    return { ok: false, error: 'No se ha podido relevar el pedido.' };
  }
  const payload = parseRpcPayload(data);
  if (payload?.status !== 'ok') {
    return fail(payload, 'No se ha podido relevar el pedido.');
  }
  return { ok: true, assignment: snapshotFromPayload(payload) };
}

export async function reassignPharmacyOrder(input: {
  pharmacyId: string;
  orderId: string;
  toProfileId: string;
}): Promise<AssignmentRpcResult> {
  const auth = await requireOrdersView(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error, code: 'forbidden' };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc('ff_reassign_pharmacy_order_v1', {
    p_pharmacy_id: input.pharmacyId,
    p_order_id: input.orderId,
    p_to_profile_id: input.toProfileId,
  });
  if (error) {
    console.error('[orders] reassign', error.message);
    return { ok: false, error: 'No se ha podido reasignar el pedido.' };
  }
  const payload = parseRpcPayload(data);
  if (payload?.status !== 'ok') {
    return fail(payload, 'No se ha podido reasignar el pedido.');
  }
  return { ok: true, assignment: snapshotFromPayload(payload) };
}

export async function listPharmacyOrderAssignments(pharmacyId: string): Promise<
  | {
      ok: true;
      assignments: Array<OrderAssignmentSnapshot & { orderId: string }>;
      members: OrderAssignmentMember[];
    }
  | { ok: false; error: string }
> {
  const auth = await requireOrdersView(pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_list_pharmacy_order_assignments_v1',
    { p_pharmacy_id: pharmacyId }
  );
  if (error) {
    if (error.message.toLowerCase().includes('does not exist')) {
      return { ok: true, assignments: [], members: [] };
    }
    console.error('[orders] assignments', error.message);
    return { ok: false, error: 'No se ha podido cargar la asignación.' };
  }
  const payload = parseRpcPayload(data);
  if (payload?.status !== 'ok') {
    return { ok: true, assignments: [], members: [] };
  }
  const assignmentsRaw = Array.isArray(payload.assignments)
    ? payload.assignments
    : [];
  const membersRaw = Array.isArray(payload.members) ? payload.members : [];
  return {
    ok: true,
    assignments: assignmentsRaw.flatMap((row) => {
      if (!row || typeof row !== 'object') return [];
      const item = row as Record<string, unknown>;
      if (typeof item.order_id !== 'string') return [];
      return [
        {
          orderId: item.order_id,
          assignedTo:
            typeof item.assigned_to === 'string' ? item.assigned_to : null,
          assignedAt:
            typeof item.assigned_at === 'string' ? item.assigned_at : null,
          assignedBy:
            typeof item.assigned_by === 'string' ? item.assigned_by : null,
          assigneeName:
            typeof item.assignee_name === 'string' ? item.assignee_name : null,
        },
      ];
    }),
    members: membersRaw
      .flatMap((row) => {
        if (!row || typeof row !== 'object') return [];
        const item = row as Record<string, unknown>;
        if (typeof item.profile_id !== 'string') return [];
        return [
          {
            profileId: item.profile_id,
            displayName:
              typeof item.display_name === 'string' && item.display_name.trim()
                ? item.display_name.trim()
                : item.profile_id,
            roleKey: typeof item.role_key === 'string' ? item.role_key : '',
          },
        ];
      })
      .sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'es', { sensitivity: 'base' })
      ),
  };
}

export async function listPharmacyOrderAssignmentEvents(input: {
  pharmacyId: string;
  orderId: string;
}): Promise<
  | { ok: true; events: OrderAssignmentEvent[] }
  | { ok: false; error: string }
> {
  const auth = await requireOrdersView(input.pharmacyId);
  if (!auth.ok) {
    return { ok: false, error: auth.error };
  }
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_list_pharmacy_order_assignment_events_v1',
    {
      p_pharmacy_id: input.pharmacyId,
      p_order_id: input.orderId,
    }
  );
  if (error) {
    if (error.message.toLowerCase().includes('does not exist')) {
      return { ok: true, events: [] };
    }
    console.error('[orders] assignment events', error.message);
    return { ok: false, error: 'No se ha podido cargar el historial.' };
  }
  const payload = parseRpcPayload(data);
  if (payload?.status !== 'ok') {
    return { ok: true, events: [] };
  }
  const eventsRaw = Array.isArray(payload.events) ? payload.events : [];
  return {
    ok: true,
    events: eventsRaw.flatMap((row) => {
      if (!row || typeof row !== 'object') return [];
      const item = row as Record<string, unknown>;
      if (typeof item.id !== 'string' || typeof item.action !== 'string') {
        return [];
      }
      if (
        item.action !== 'claim' &&
        item.action !== 'handover' &&
        item.action !== 'reassign' &&
        item.action !== 'assign' &&
        item.action !== 'unassign'
      ) {
        return [];
      }
      return [
        {
          id: item.id,
          action: item.action,
          fromName: typeof item.from_name === 'string' ? item.from_name : null,
          toName: typeof item.to_name === 'string' ? item.to_name : null,
          actorName:
            typeof item.actor_name === 'string' && item.actor_name.trim()
              ? item.actor_name.trim()
              : 'Cuenta sin identificar',
          createdAt:
            typeof item.created_at === 'string' ? item.created_at : '',
        },
      ];
    }),
  };
}

