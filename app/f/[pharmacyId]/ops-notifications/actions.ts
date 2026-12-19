'use server';

import { getPharmacyOpsNotificationSnapshot } from '@/lib/pharmacy/ops-notifications';

export async function getPharmacyOpsNotificationSnapshotAction(
  pharmacyId: string
) {
  return getPharmacyOpsNotificationSnapshot(pharmacyId);
}
