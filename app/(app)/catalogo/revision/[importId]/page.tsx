import { redirect } from 'next/navigation';

import { DocImportReviewPage } from '@/components/catalogo/master/doc-import-review-page';
import { resolvePlatformAccess } from '@/lib/auth/platform';
import { masterCatalogUiEnabled } from '@/lib/catalog/catalog-runtime';
import { masterCatalogSchemaReady } from '@/lib/catalog/master-ready';

export const dynamic = 'force-dynamic';

export default async function CatalogoRevisionPage({
  params,
}: {
  params: { importId: string };
}) {
  const access = await resolvePlatformAccess();
  if (access.status === 'unauthenticated') redirect('/login');
  const maestroReady =
    access.status === 'authorized' &&
    access.platformScope === 'superadmin' &&
    masterCatalogUiEnabled() &&
    (await masterCatalogSchemaReady());
  if (!maestroReady) redirect('/catalogo');

  return (
    <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-4">
      <DocImportReviewPage importId={params.importId} />
    </div>
  );
}
