import { NextResponse } from 'next/server';

import { getAppBuildInfo } from '@/lib/customer/app-build-info';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** Build público para aviso PWA / QA (sin secretos). */
export async function GET() {
  const info = getAppBuildInfo();
  return NextResponse.json(
    {
      ...info,
      deployedAt: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
