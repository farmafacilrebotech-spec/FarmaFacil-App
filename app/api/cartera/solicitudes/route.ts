import { NextResponse } from 'next/server';

import { normalizePublicPortfolioRequest } from '@/lib/cartera/public-request';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

function stagingOnly(): boolean {
  const appEnv = (process.env.FF_APP_ENV ?? '').trim().toLowerCase();
  const publicEnv = (process.env.NEXT_PUBLIC_APP_ENV ?? '').trim().toLowerCase();
  return appEnv === 'staging' || publicEnv === 'staging';
}

function productionProject(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return url.includes('gsnohwsvjxpjfcsstnfd');
}

export async function POST(request: Request) {
  if (!stagingOnly() || productionProject()) {
    return NextResponse.json(
      { success: false, error: 'La recepción de solicitudes solo está abierta en STAGING.' },
      { status: 403 }
    );
  }

  const expected = process.env.FF_CARTERA_INTAKE_SECRET?.trim() ?? '';
  const provided = request.headers.get('x-ff-cartera-intake')?.trim() ?? '';
  if (!expected || provided !== expected) {
    return NextResponse.json(
      { success: false, error: 'No autorizado.' },
      { status: 401 }
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Solicitud no válida.' },
      { status: 400 }
    );
  }

  const normalized = normalizePublicPortfolioRequest(raw);
  if (!normalized.ok) {
    return NextResponse.json(
      { success: false, error: normalized.error },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('ff_portfolio_ingest_public_request', {
    p_payload: normalized.payload,
  });
  if (error) {
    console.error('[cartera] intake', error.message);
    return NextResponse.json(
      { success: false, error: 'No se ha podido registrar la solicitud.' },
      { status: 502 }
    );
  }

  return NextResponse.json({ success: true, result: data });
}
