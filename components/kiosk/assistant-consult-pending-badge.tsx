'use client';

import { useOpsNotifications } from '@/components/pharmacy-tenant/ops-notifications-provider';
import { cn } from '@/lib/utils';

/**
 * Contador de consultas pendientes junto al ítem del sidebar.
 * Misma fuente que la bandeja y la campana: OpsNotificationsProvider.pendingConsults.
 */
export function AssistantConsultPendingBadge({
  pharmacyId,
  collapsed,
}: {
  pharmacyId: string;
  collapsed: boolean;
}) {
  const { snapshot, pharmacyId: ctxPharmacyId } = useOpsNotifications();
  const count =
    ctxPharmacyId === pharmacyId ? snapshot.pendingConsults : 0;

  if (count < 1) return null;

  return (
    <span
      className={cn(
        'inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white',
        collapsed && 'lg:absolute lg:right-1 lg:top-1'
      )}
      aria-label={`${count} consultas pendientes`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
