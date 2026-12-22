import { createClient } from '@/lib/supabase/server';
import { masterCatalogUiEnabled } from './catalog-runtime.ts';

export async function masterCatalogSchemaReady(): Promise<boolean> {
  if (!masterCatalogUiEnabled()) return false;
  try {
    const supabase = createClient();
    const { error } = await supabase
      .from('ff_catalog_commercial_refs')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}
