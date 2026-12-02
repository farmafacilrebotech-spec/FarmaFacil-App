'use client';

import * as React from 'react';

import { getPharmacyOpsNotificationSnapshotAction } from '@/app/f/[pharmacyId]/ops-notifications/actions';
import {
  OPS_NOTIFICATION_POLL_MS,
  type OpsNotificationSnapshot,
} from '@/lib/pharmacy/ops-notifications-shared';

const EMPTY: OpsNotificationSnapshot = {
  pendingOrders: 0,
  pendingConsults: 0,
  items: [],
};

type OpsNotificationsContextValue = {
  pharmacyId: string;
  snapshot: OpsNotificationSnapshot;
  loading: boolean;
  refresh: () => Promise<void>;
};

const OpsNotificationsContext =
  React.createContext<OpsNotificationsContextValue | null>(null);

/**
 * Una sola fuente de verdad para campana + badge de pedidos.
 * Polling solo con pestaña visible; refresh al recuperar foco.
 */
export function OpsNotificationsProvider({
  pharmacyId,
  children,
}: {
  pharmacyId: string;
  children: React.ReactNode;
}) {
  const [snapshot, setSnapshot] =
    React.useState<OpsNotificationSnapshot>(EMPTY);
  const [loading, setLoading] = React.useState(true);

  const refresh = React.useCallback(async () => {
    const result = await getPharmacyOpsNotificationSnapshotAction(pharmacyId);
    if (!result.ok) return;
    setSnapshot(result.snapshot);
    setLoading(false);
  }, [pharmacyId]);

  React.useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    async function tick() {
      if (cancelled) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      await refresh();
    }

    void tick();

    function schedule() {
      if (timer) window.clearInterval(timer);
      timer = window.setInterval(() => void tick(), OPS_NOTIFICATION_POLL_MS);
    }

    schedule();

    function onVisibility() {
      if (document.visibilityState === 'visible') {
        void tick();
        schedule();
      } else if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    }

    function onFocus() {
      void tick();
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, [pharmacyId, refresh]);

  const value = React.useMemo(
    () => ({ pharmacyId, snapshot, loading, refresh }),
    [pharmacyId, snapshot, loading, refresh]
  );

  return (
    <OpsNotificationsContext.Provider value={value}>
      {children}
    </OpsNotificationsContext.Provider>
  );
}

export function useOpsNotifications(): OpsNotificationsContextValue {
  const ctx = React.useContext(OpsNotificationsContext);
  if (!ctx) {
    throw new Error(
      'useOpsNotifications debe usarse dentro de OpsNotificationsProvider'
    );
  }
  return ctx;
}
