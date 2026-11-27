import { NextResponse, type NextRequest } from 'next/server';

import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import {
  appendImportActivity,
  importReportCsv,
  importReportXlsx,
} from '@/lib/catalog/universal-import-store';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: { id: string } }
) {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') {
    return new NextResponse('No autorizado', { status: 401 });
  }
  const importId = context.params.id;
  if (!/^[0-9a-f-]{36}$/i.test(importId)) {
    return new NextResponse('No encontrado', { status: 404 });
  }
  const xlsx = request.nextUrl.searchParams.get('formato') === 'xlsx';
  const profileId = access.staff.profile_id;
  const actorName = access.staff.full_name;
  if (xlsx) {
    const body = await importReportXlsx(profileId, importId);
    await appendImportActivity({ profileId, importId, action: 'report_xlsx', actorName });
    return new NextResponse(new Uint8Array(body), {
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': `attachment; filename="validacion-catalogo-${importId}.xlsx"`,
      },
    });
  }
  const csv = await importReportCsv(profileId, importId);
  await appendImportActivity({ profileId, importId, action: 'report_csv', actorName });
  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="validacion-catalogo-${importId}.csv"`,
    },
  });
}
