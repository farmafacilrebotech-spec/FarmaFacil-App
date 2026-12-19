'use server';

import { searchKioskCatalog } from '@/lib/kiosk/catalog';

export async function searchKioskCatalogAction(input: {
  query?: string;
  limit?: number;
  offset?: number;
}) {
  return searchKioskCatalog(input);
}
