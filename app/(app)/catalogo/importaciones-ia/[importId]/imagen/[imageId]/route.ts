import { NextResponse } from 'next/server';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { loadDocumentaryImage } from '@/lib/catalog/doc-import/store';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: { importId: string; imageId: string } }
) {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return new NextResponse('No autorizado', { status: 401 });
  }
  const { importId, imageId } = context.params;
  if (!/^[0-9a-f-]{36}$/i.test(importId) || !/^[0-9a-f-]{36}$/i.test(imageId)) {
    return new NextResponse('No encontrado', { status: 404 });
  }
  const image = await loadDocumentaryImage(access.staff.profile_id, importId, imageId);
  if (!image) return new NextResponse('No encontrado', { status: 404 });
  const source = image.thumb && image.thumb.length ? image.thumb : image.content;
  const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'content-type': image.mime_type || 'image/jpeg',
      'cache-control': 'private, max-age=120',
    },
  });
}
