'use client';

import * as React from 'react';

import { getPharmacyOpsNotificationSnapshotAction } from '@/app/f/[pharmacyId]/ops-notifications/actions';
import { OPS_NOTIFICATION_POLL_MS } from '@/lib/pharmacy/ops-notifications-shared';
import { cn } from '@/lib/utils';

export function OrdersPendingBadge({
  pharmacyId,
  collapsed,
}: {
  pharmacyId: string;
  collapsed: boolean;
}) {
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      const result = await getPharmacyOpsNotificationSnapshotAction(pharmacyId);
      if (cancelled || !result.ok) return;
      setCount(result.snapshot.pendingOrders);
    }
    void load();
    const id = window.setInterval(() => void load(), OPS_NOTIFICATION_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [pharmacyId]);

  if (count < 1) return null;

  return (
    <span
      className={cn(
        'inline-flex min-w-5 items-center justify-center rounded-full bg-sky-500 px-1.5 text-[10px] font-bold text-white',
        collapsed && 'lg:absolute lg:right-1 lg:top-1'
      )}
      aria-label={`${count} pedidos pendientes`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}
