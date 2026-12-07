/**
 * Descarga PDF de presupuesto vía ruta API dedicada.
 * Motivo: en Vercel, @sparticuz/chromium/bin solo se incluye de forma fiable
 * cuando outputFileTracingIncludes apunta a una ruta App Router concreta
 * (p. ej. /api/commercial/quote-pdf). Las Server Actions no reciben ese tracing.
 */
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';

import { getCurrentProfile } from '@/lib/auth/platform';
import { buildCommercialQuotePdf } from '@/lib/commercial/quote-pdf';
import {
  parseQuoteInternalMeta,
  serializeQuoteInternalMeta,
} from '@/lib/commercial/quote-meta';
import type { CommercialQuoteSnapshot } from '@/lib/commercial/quote-types';
import { canManageCommercialQuotes } from '@/lib/commercial/quote-queries';
import { formatHtmlToPdfError } from '@/lib/pdf/html-to-pdf';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const quoteId = String(url.searchParams.get('quoteId') ?? '').trim();
  if (!UUID_RE.test(quoteId)) {
    return NextResponse.json(
      { ok: false, error: 'Presupuesto no válido.' },
      { status: 400 }
    );
  }

  const canManage = await canManageCommercialQuotes();
  if (!canManage) {
    return NextResponse.json(
      { ok: false, error: 'Sin permiso para descargar presupuestos.' },
      { status: 403 }
    );
  }

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('id, reference_code, created_at, snapshot, internal_notes')
    .eq('id', quoteId)
    .maybeSingle();

  if (error || !row) {
    return NextResponse.json(
      { ok: false, error: 'Presupuesto no encontrado.' },
      { status: 404 }
    );
  }

  const snapshot = row.snapshot as CommercialQuoteSnapshot | null;
  if (!snapshot || snapshot.v !== 1) {
    return NextResponse.json(
      { ok: false, error: 'El presupuesto no tiene snapshot válido.' },
      { status: 422 }
    );
  }

  const referenceCode =
    (row.reference_code as string | null) ?? quoteId.slice(0, 8);

  // Camino caliente: servir artefacto ya generado (sin relanzar Chromium).
  const existingMeta = parseQuoteInternalMeta(
    row.internal_notes as string | null
  );
  const cachedPath = existingMeta.pdfDocument?.storagePath ?? null;
  const cachedName =
    existingMeta.pdfDocument?.filename ?? `presupuesto-${referenceCode}.pdf`;
  if (cachedPath) {
    const { data: cachedBlob, error: downloadError } = await supabase.storage
      .from('email-attachments')
      .download(cachedPath);
    if (!downloadError && cachedBlob) {
      const cachedBytes = new Uint8Array(await cachedBlob.arrayBuffer());
      const cachedSha =
        existingMeta.pdfDocument?.sha256 ??
        createHash('sha256').update(cachedBytes).digest('hex');
      return new NextResponse(Buffer.from(cachedBytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${cachedName}"`,
          'Cache-Control': 'private, max-age=60',
          'X-Quote-Reference': referenceCode,
          'X-Pdf-Sha256': cachedSha,
          'X-Pdf-Cache': 'hit',
        },
      });
    }
  }

  let pdf: Awaited<ReturnType<typeof buildCommercialQuotePdf>>;
  try {
    pdf = await buildCommercialQuotePdf({
      referenceCode,
      createdAt: row.created_at as string,
      snapshot,
    });
  } catch (err) {
    console.error('[commercial-quotes] api pdf', err);
    return NextResponse.json(
      { ok: false, error: formatHtmlToPdfError(err), code: 'pdf_failed' },
      { status: 500 }
    );
  }

  const sha256 = createHash('sha256').update(pdf.bytes).digest('hex');
  const profile = await getCurrentProfile();
  const by = profile.profile?.id ?? null;
  const storagePath = `commercial-quotes/${quoteId}/${pdf.filename}`;

  const { error: uploadError } = await supabase.storage
    .from('email-attachments')
    .upload(storagePath, Buffer.from(pdf.bytes), {
      contentType: 'application/pdf',
      upsert: true,
    });

  let meta = existingMeta;
  meta = {
    ...meta,
    pdfDocument: {
      filename: pdf.filename,
      storagePath: uploadError ? null : storagePath,
      sha256,
      generatedAt: new Date().toISOString(),
      generatedBy: by,
      engine: pdf.source,
    },
  };
  await supabase
    .from('commercial_quotes')
    .update({
      internal_notes: serializeQuoteInternalMeta(meta),
      updated_by: by,
    })
    .eq('id', quoteId);

  if (uploadError) {
    console.warn(
      '[commercial-quotes] api pdf storage',
      uploadError.message.slice(0, 160)
    );
  }

  return new NextResponse(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${pdf.filename}"`,
      'Cache-Control': 'no-store',
      'X-Quote-Reference': referenceCode,
      'X-Pdf-Sha256': sha256,
      'X-Pdf-Cache': 'miss',
    },
  });
}
