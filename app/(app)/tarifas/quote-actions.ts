'use server';

import { createHash } from 'node:crypto';

import { revalidatePath } from 'next/cache';

import { createClient } from '@/lib/supabase/server';
import {
  getCurrentProfile,
  hasPlatformPermission,
} from '@/lib/auth/platform';
import {
  buildCommercialQuoteLines,
  buildCommercialQuoteSnapshot,
  buildQuoteBreakdown,
  buildQuoteDocumentHtml,
  defaultValidUntilIso,
} from '@/lib/commercial/quote-document';
import {
  buildCommercialQuotePdf,
  pdfBytesToBase64,
} from '@/lib/commercial/quote-pdf';
import { formatHtmlToPdfError } from '@/lib/pdf/html-to-pdf';
import {
  appendEmailSend,
  appendStatusHistory,
  canTransitionQuoteStatus,
  parseQuoteInternalMeta,
  serializeQuoteInternalMeta,
} from '@/lib/commercial/quote-meta';
import { resolveCurrentTariffVersionId } from '@/lib/commercial/quote-queries';
import {
  COMMERCIAL_QUOTE_STATUSES,
  type CommercialQuoteSnapshot,
  type CommercialQuoteStatus,
} from '@/lib/commercial/quote-types';
import {
  applyImplantationCompensation,
  compensableImplantationRows,
  IMPLANTATION_CONCEPTS,
} from '@/lib/commercial/implantation-payments';
import {
  type BillingInterval,
  type CommercialPlanId,
  type CommercialTariffConfig,
  type SaasCohortPricing,
} from '@/lib/tarifas';
import { loadTariffConfigForSession } from '@/lib/commercial/tariff-queries';
import { sendTransactionalEmail } from '@/lib/email/send';
import {
  COMMERCIAL_QUOTE_EMAIL_FROM,
  buildCommercialQuoteEmailBodies,
} from '@/lib/email/commercial-quote-email';
import {
  applyStagingEmailSubjectPrefix,
  getCorporateEmailSendMode,
} from '@/lib/email/send-config';
import { assertCorporateEmailRecipientsAllowed } from '@/lib/email/send-recipient-allowlist';
import { loadCurrentIssuerProfile } from '@/lib/issuer/platform-issuer';
import type {
  CommercialQuotePaymentMethod,
  QuoteSnapshotPartyFiscal,
} from '@/lib/commercial/quote-types';

function vatFromNet(netCents: number, vatBps: number): number {
  return Math.round((Math.max(0, netCents) * vatBps) / 10_000);
}

async function pharmacyIsInternalTest(pharmacyId: string): Promise<boolean> {
  const supabase = createClient();
  const { data } = await supabase
    .from('pharmacy_settings')
    .select('extra')
    .eq('pharmacy_id', pharmacyId)
    .maybeSingle();
  const extra = data?.extra;
  return Boolean(
    extra &&
      typeof extra === 'object' &&
      !Array.isArray(extra) &&
      (extra as Record<string, unknown>).internal_test === true
  );
}

function markInternalTestSnapshot(snapshot: CommercialQuoteSnapshot): void {
  snapshot.internalTestSimulation = true;
  const mark =
    'Simulación de farmacia de pruebas internas. No es ingreso, ni factura, ni contrato.';
  if (!snapshot.notes?.includes(mark)) {
    snapshot.notes = snapshot.notes ? `${snapshot.notes}\n${mark}` : mark;
  }
}

export type QuoteActionResult<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code?: string };

function revalidateQuotes(quoteId?: string) {
  revalidatePath('/tarifas');
  revalidatePath('/presupuestos');
  if (quoteId) revalidatePath(`/presupuestos/${quoteId}`);
}

async function requireQuotesManage(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const r = await hasPlatformPermission('platform.commercial_quotes.manage');
  if (!r.ok) {
    return {
      ok: false,
      error: 'Sin permiso para gestionar presupuestos comerciales.',
    };
  }
  return { ok: true };
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function makeReferenceCode(): string {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `FF-PRE-${y}${m}${day}-${rand}`;
}

function isCommercialQuoteEmailDryRunEnv(): boolean {
  const sendMode = getCorporateEmailSendMode();
  if (sendMode.enabled && sendMode.dryRun) return true;
  return ['1', 'true', 'yes'].includes(
    (process.env.FF_COMMERCIAL_QUOTE_EMAIL_DRY_RUN ?? '').trim().toLowerCase()
  );
}

export async function getCommercialEmailSendReadiness(): Promise<{
  canSend: boolean;
  missing: string[];
  fromConfigured: string | null;
  /** Si true, «Enviar» solo simula (PDF sí, Resend no). */
  dryRun: boolean;
}> {
  const missing: string[] = [];
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) missing.push('RESEND_API_KEY');

  // Solo remitente realmente configurado. No inventar onboarding@resend.dev.
  const from = process.env.EMAIL_FROM?.trim() || null;
  if (!from) missing.push('EMAIL_FROM');

  return {
    canSend: missing.length === 0,
    missing,
    fromConfigured: missing.length === 0 ? from : null,
    dryRun: isCommercialQuoteEmailDryRunEnv(),
  };
}

type SaveCommercialQuoteFields = {
  pharmacyId?: string | null;
  pharmacyName?: string | null;
  clientName: string;
  contactName: string;
  contactEmail: string;
  planId: CommercialPlanId;
  interval: BillingInterval;
  cohortPricing: SaasCohortPricing;
  kioskCount: number;
  onsiteInstallIncluded: boolean;
  pilotIncludesKiosk?: boolean;
  priorPilot?: 'none' | 'app' | 'app_kiosk';
  notes?: string | null;
  validUntil?: string | null;
  paymentMethod?: CommercialQuotePaymentMethod | '' | null;
  billingPeriodicity?: BillingInterval | null;
  recipientFiscal?: QuoteSnapshotPartyFiscal | null;
};

export async function saveCommercialQuoteAction(
  input: SaveCommercialQuoteFields
): Promise<QuoteActionResult<{ quoteId: string; referenceCode: string }>> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const clientName = input.clientName.trim();
  const contactName = input.contactName.trim();
  const contactEmail = input.contactEmail.trim().toLowerCase();
  const pharmacyId = input.pharmacyId?.trim() || null;

  if (!clientName && !pharmacyId) {
    return {
      ok: false,
      error: 'Indica una farmacia o el nombre del cliente potencial.',
    };
  }
  if (!contactName) {
    return { ok: false, error: 'Indica la persona de contacto.' };
  }
  if (!contactEmail || !isValidEmail(contactEmail)) {
    return { ok: false, error: 'Indica un email de contacto válido.' };
  }
  const profile = await getCurrentProfile();
  const createdBy = profile.profile?.id ?? null;

  const tariffLoad = await loadTariffConfigForSession();
  const config: CommercialTariffConfig = tariffLoad.config;
  const tariffVersionId = await resolveCurrentTariffVersionId();
  if (!tariffVersionId) {
    return {
      ok: false,
      error: 'No hay una versión de tarifa vigente para asociar el presupuesto.',
    };
  }

  const pharmacyName = input.pharmacyName?.trim() || null;
  const resolvedClientName = clientName || pharmacyName || 'Cliente';
  const supabase = createClient();
  const issuerRow = await loadCurrentIssuerProfile(supabase);

  const docInput = {
    config,
    clientName: resolvedClientName,
    contactName,
    contactEmail,
    pharmacyId,
    pharmacyName,
    planId: input.planId,
    interval: input.interval,
    cohortPricing: input.cohortPricing,
    kioskCount: input.kioskCount,
    onsiteInstallIncluded: input.onsiteInstallIncluded,
    pilotIncludesKiosk: input.pilotIncludesKiosk === true,
    priorPilot: input.priorPilot ?? 'none',
    notes: input.notes ?? null,
    validUntil: input.validUntil?.trim() || defaultValidUntilIso(),
    paymentMethod: input.paymentMethod || null,
    billingPeriodicity: input.billingPeriodicity ?? input.interval,
    recipientFiscal: input.recipientFiscal ?? null,
    issuer: issuerRow
      ? {
          commercialName: issuerRow.commercial_name,
          legalName: issuerRow.legal_name,
          taxId: issuerRow.tax_id,
          fiscalAddress: issuerRow.fiscal_address,
          billingEmail: issuerRow.billing_email,
        }
      : null,
  };

  const breakdown = buildQuoteBreakdown(docInput);
  const snapshot = buildCommercialQuoteSnapshot(docInput, breakdown);
  const referenceCode = makeReferenceCode();
  const internalTest = pharmacyId
    ? await pharmacyIsInternalTest(pharmacyId)
    : false;
  if (internalTest) markInternalTestSnapshot(snapshot);

  // Compensación de implantaciones ya abonadas (farmacia vinculada).
  let compensationAllocations: Array<{
    paymentId: string;
    appliedCents: number;
  }> = [];
  const priorPilot = input.priorPilot ?? 'none';
  const skipPaymentCompensation =
    input.planId === 'pilot' || priorPilot !== 'none';
  if (pharmacyId && !skipPaymentCompensation) {
    const { data: payRows } = await supabase
      .from('pharmacy_implantation_payments')
      .select(
        'id, concept, net_cents, applied_cents, payment_status, is_simulation, counts_as_commercial_income'
      )
      .eq('pharmacy_id', pharmacyId);

    const pendingPayments = compensableImplantationRows(
      (payRows ?? []).map((r) => ({
        id: String(r.id),
        concept: String(r.concept ?? ''),
        paymentStatus: String(r.payment_status ?? ''),
        netCents: Number(r.net_cents) || 0,
        appliedCents: Number(r.applied_cents) || 0,
        isSimulation: r.is_simulation === true,
        countsAsCommercialIncome: r.counts_as_commercial_income !== false,
      })),
      { includeSimulation: internalTest }
    );

    if (pendingPayments.length > 0) {
      const applied = applyImplantationCompensation({
        initialNetCents: snapshot.breakdown.oneTimeNetCents,
        payments: pendingPayments.map((p) => ({
          id: p.id,
          pendingCents: p.pendingCents,
        })),
      });
      if (applied.compensatedCents > 0) {
        const oneTimeNet = applied.pendingInitialNetCents;
        const oneTimeVat = vatFromNet(oneTimeNet, snapshot.vatBps);
        const oneTimeGross = oneTimeNet + oneTimeVat;
        const delta = applied.compensatedCents;
        const firstYearNet = Math.max(
          0,
          snapshot.breakdown.firstYearNetCents - delta
        );
        const firstYearVat = vatFromNet(firstYearNet, snapshot.vatBps);
        snapshot.implantationCompensation = {
          originalOneTimeNetCents: applied.originalInitialNetCents,
          compensatedCents: applied.compensatedCents,
          allocations: applied.allocations.map((a) => {
            const src = pendingPayments.find((p) => p.id === a.paymentId);
            const concept = src?.concept;
            return {
              paymentId: a.paymentId,
              appliedCents: a.appliedCents,
              concept,
              label: concept
                ? IMPLANTATION_CONCEPTS[concept]?.label
                : undefined,
            };
          }),
        };
        snapshot.breakdown = {
          ...snapshot.breakdown,
          oneTimeNetCents: oneTimeNet,
          oneTimeVatCents: oneTimeVat,
          oneTimeGrossCents: oneTimeGross,
          firstYearNetCents: firstYearNet,
          firstYearVatCents: firstYearVat,
          firstYearGrossCents: firstYearNet + firstYearVat,
        };
        compensationAllocations = applied.allocations;
      }
    }
  }

  const lines = buildCommercialQuoteLines(snapshot);
  if (
    snapshot.implantationCompensation &&
    snapshot.implantationCompensation.compensatedCents > 0
  ) {
    lines.push({
      lineType: 'one_time_discount',
      description: snapshot.internalTestSimulation
        ? 'Compensación simulada de implantación. No es ingreso.'
        : 'Compensación implantaciones ya abonadas',
      quantity: 1,
      unitCents: -snapshot.implantationCompensation.compensatedCents,
      lineNetCents: -snapshot.implantationCompensation.compensatedCents,
      sortOrder: lines.length,
      metadata: {
        kind: 'implantation_compensation',
        allocations: snapshot.implantationCompensation.allocations,
      },
    });
  }

  const meta = appendStatusHistory(
    { v: 1, history: [], emailSends: [] },
    {
      at: new Date().toISOString(),
      from: null,
      to: 'draft',
      by: createdBy,
      note: 'Presupuesto creado desde el simulador',
    }
  );

  const { data: inserted, error } = await supabase
    .from('commercial_quotes')
    .insert({
      reference_code: referenceCode,
      status: 'draft',
      prospect_name: resolvedClientName,
      pharmacy_id: pharmacyId,
      commercial_sku_key: input.planId,
      billing_interval: input.interval,
      kiosk_count: breakdown.kioskCount,
      tariff_version_id: tariffVersionId,
      snapshot,
      one_time_net_cents: snapshot.breakdown.oneTimeNetCents,
      one_time_vat_cents: snapshot.breakdown.oneTimeVatCents,
      one_time_gross_cents: snapshot.breakdown.oneTimeGrossCents,
      recurring_net_cents: snapshot.breakdown.recurringNetCents,
      recurring_vat_cents: snapshot.breakdown.recurringVatCents,
      recurring_gross_cents: snapshot.breakdown.recurringGrossCents,
      first_year_net_cents: snapshot.breakdown.firstYearNetCents,
      first_year_vat_cents: snapshot.breakdown.firstYearVatCents,
      first_year_gross_cents: snapshot.breakdown.firstYearGrossCents,
      currency: 'EUR',
      valid_until: snapshot.validUntil,
      notes: snapshot.notes,
      internal_notes: serializeQuoteInternalMeta(meta),
      created_by: createdBy,
      updated_by: createdBy,
    })
    .select('id')
    .maybeSingle();

  if (error || !inserted?.id) {
    console.error('[commercial-quotes] insert', error?.code, error?.message);
    return {
      ok: false,
      error: 'No se ha podido guardar el presupuesto.',
    };
  }

  if (lines.length > 0) {
    const { error: linesError } = await supabase
      .from('commercial_quote_lines')
      .insert(
        lines.map((l) => ({
          quote_id: inserted.id,
          line_type: l.lineType,
          description: l.description,
          quantity: l.quantity,
          unit_cents: l.unitCents,
          line_net_cents: l.lineNetCents,
          sort_order: l.sortOrder,
          metadata: l.metadata ?? {},
        }))
      );
    if (linesError) {
      console.error(
        '[commercial-quotes] lines',
        linesError.code,
        linesError.message
      );
      // Presupuesto ya creado; las líneas son auxiliares para PDF (snapshot basta).
    }
  }

  // Marcar compensaciones aplicadas (idempotente por fila).
  for (const alloc of compensationAllocations) {
    const { data: row } = await supabase
      .from('pharmacy_implantation_payments')
      .select('applied_cents, amount_paid_cents')
      .eq('id', alloc.paymentId)
      .maybeSingle();
    if (!row) continue;
    const nextApplied =
      (Number(row.applied_cents) || 0) + alloc.appliedCents;
    await supabase
      .from('pharmacy_implantation_payments')
      .update({
        applied_cents: Math.min(
          nextApplied,
          Number(row.amount_paid_cents) || nextApplied
        ),
        applied_to_quote_id: inserted.id,
        applied_at: new Date().toISOString(),
      })
      .eq('id', alloc.paymentId)
      .is('applied_to_quote_id', null);
  }

  revalidateQuotes();
  return { ok: true, quoteId: inserted.id as string, referenceCode };
}

export async function updateCommercialQuoteStatusAction(input: {
  quoteId: string;
  status: CommercialQuoteStatus;
  note?: string | null;
}): Promise<QuoteActionResult<{ status: CommercialQuoteStatus }>> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  if (!COMMERCIAL_QUOTE_STATUSES.includes(input.status)) {
    return { ok: false, error: 'Estado no válido.' };
  }

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('id, status, internal_notes')
    .eq('id', input.quoteId)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }

  const from = row.status as CommercialQuoteStatus;
  const to = input.status;
  if (!canTransitionQuoteStatus(from, to)) {
    return {
      ok: false,
      error: `No se puede pasar de ${from} a ${to}.`,
    };
  }

  const profile = await getCurrentProfile();
  const by = profile.profile?.id ?? null;
  const meta = appendStatusHistory(
    parseQuoteInternalMeta(row.internal_notes as string | null),
    {
      at: new Date().toISOString(),
      from,
      to,
      by,
      note: input.note?.trim() || null,
    }
  );

  const { error: updError } = await supabase
    .from('commercial_quotes')
    .update({
      status: to,
      internal_notes: serializeQuoteInternalMeta(meta),
      updated_by: by,
    })
    .eq('id', input.quoteId);

  if (updError) {
    console.error('[commercial-quotes] status', updError.code, updError.message);
    return { ok: false, error: 'No se ha podido actualizar el estado.' };
  }

  revalidateQuotes(input.quoteId);
  return { ok: true, status: to };
}

export async function getCommercialQuoteDocumentAction(
  quoteId: string
): Promise<
  QuoteActionResult<{
    pdfBase64: string;
    filename: string;
    referenceCode: string;
    mimeType: 'application/pdf';
  }>
> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('id, reference_code, created_at, snapshot, internal_notes')
    .eq('id', quoteId)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }

  const snapshot = row.snapshot as CommercialQuoteSnapshot | null;
  if (!snapshot || snapshot.v !== 1) {
    return { ok: false, error: 'El presupuesto no tiene snapshot válido.' };
  }

  const referenceCode =
    (row.reference_code as string | null) ?? quoteId.slice(0, 8);

  let pdf: Awaited<ReturnType<typeof buildCommercialQuotePdf>>;
  try {
    pdf = await buildCommercialQuotePdf({
      referenceCode,
      createdAt: row.created_at as string,
      snapshot,
    });
  } catch (err) {
    console.error('[commercial-quotes] pdf', err);
    return { ok: false, error: formatHtmlToPdfError(err), code: 'pdf_failed' };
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

  let meta = parseQuoteInternalMeta(row.internal_notes as string | null);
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
      '[commercial-quotes] pdf storage',
      uploadError.message
    );
  } else {
    await supabase.from('commercial_quote_documents').insert({
      quote_id: quoteId,
      filename: pdf.filename,
      storage_path: storagePath,
      content_sha256: sha256,
      byte_size: pdf.bytes.byteLength,
      mime_type: 'application/pdf',
      created_by: by,
    });
  }

  revalidateQuotes(quoteId);
  return {
    ok: true,
    pdfBase64: pdfBytesToBase64(pdf.bytes),
    filename: pdf.filename,
    referenceCode,
    mimeType: 'application/pdf',
  };
}

/**
 * Registro explícito de aceptación comercial (draft|sent → accepted).
 * Conserva el snapshot económico; no genera contrato automáticamente.
 */
export async function acceptCommercialQuoteAction(input: {
  quoteId: string;
  note?: string | null;
  confirmed: boolean;
}): Promise<QuoteActionResult<{ status: CommercialQuoteStatus }>> {
  if (!input.confirmed) {
    return {
      ok: false,
      error: 'Debes confirmar la aceptación del presupuesto.',
      code: 'confirmation_required',
    };
  }
  return updateCommercialQuoteStatusAction({
    quoteId: input.quoteId,
    status: 'accepted',
    note:
      input.note?.trim() ||
      'Aceptación registrada explícitamente desde SuperAdmin.',
  });
}

/**
 * HTML corporativo PRE-05 (plantilla aprobada) para imprimir / descargar.
 * Logo oficial incrustado en servidor; importes desde el snapshot guardado.
 */
export async function getCommercialQuoteHtmlAction(
  quoteId: string
): Promise<
  QuoteActionResult<{
    html: string;
    filename: string;
    referenceCode: string;
  }>
> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('id, reference_code, created_at, snapshot')
    .eq('id', quoteId)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }
  const snapshot = row.snapshot as CommercialQuoteSnapshot | null;
  if (!snapshot || snapshot.v !== 1) {
    return { ok: false, error: 'El presupuesto no tiene snapshot válido.' };
  }

  const referenceCode =
    (row.reference_code as string | null) ?? quoteId.slice(0, 8);
  const html = buildQuoteDocumentHtml({
    referenceCode,
    createdAt: row.created_at as string,
    snapshot,
  });
  return {
    ok: true,
    html,
    filename: `presupuesto-${referenceCode}.html`,
    referenceCode,
  };
}

/**
 * Envía el presupuesto por email tras confirmación en UI.
 * Requiere RESEND_API_KEY y remitente corporativo. No usa fallback Resend.
 */
export async function sendCommercialQuoteEmailAction(input: {
  quoteId: string;
  confirmed: boolean;
}): Promise<
  QuoteActionResult<{
    emailStatus: 'sent' | 'failed' | 'not_configured' | 'simulated';
    to: string;
    /** Transporte controlado: PDF generado, sin Resend. */
    dryRun?: boolean;
  }>
> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  if (!input.confirmed) {
    return {
      ok: false,
      error: 'Debes confirmar el envío antes de mandar el email.',
      code: 'confirmation_required',
    };
  }

  const readiness = await getCommercialEmailSendReadiness();
  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select(
      'id, reference_code, status, snapshot, internal_notes, prospect_name, created_at'
    )
    .eq('id', input.quoteId)
    .maybeSingle();

  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }

  const snapshot = row.snapshot as CommercialQuoteSnapshot | null;
  if (!snapshot || snapshot.v !== 1) {
    return { ok: false, error: 'Snapshot inválido.' };
  }
  if (snapshot.internalTestSimulation) {
    return {
      ok: true,
      emailStatus: 'simulated',
      to: snapshot.contactEmail?.trim().toLowerCase() || '',
      dryRun: true,
    };
  }

  const to = snapshot.contactEmail?.trim().toLowerCase();
  if (!to || !isValidEmail(to)) {
    return {
      ok: false,
      error: 'El presupuesto no tiene un email de contacto válido.',
    };
  }

  const profile = await getCurrentProfile();
  const by = profile.profile?.id ?? null;
  let meta = parseQuoteInternalMeta(row.internal_notes as string | null);
  const referenceCode =
    (row.reference_code as string | null) ?? input.quoteId.slice(0, 8);

  if (!readiness.canSend) {
    meta = appendEmailSend(meta, {
      at: new Date().toISOString(),
      to,
      status: 'not_configured',
      error: `Falta configuración: ${readiness.missing.join(', ')}`,
      by,
    });
    await supabase
      .from('commercial_quotes')
      .update({
        internal_notes: serializeQuoteInternalMeta(meta),
        updated_by: by,
      })
      .eq('id', input.quoteId);
    revalidateQuotes();
    return {
      ok: false,
      code: 'not_configured',
      error: `El envío no está habilitado. Falta: ${readiness.missing.join(', ')}. La descarga del presupuesto sí está disponible.`,
    };
  }

  let pdf: Awaited<ReturnType<typeof buildCommercialQuotePdf>>;
  try {
    pdf = await buildCommercialQuotePdf({
      referenceCode,
      createdAt: row.created_at as string,
      snapshot,
    });
  } catch (err) {
    console.error('[commercial-quotes] email pdf', err);
    return {
      ok: false,
      error: formatHtmlToPdfError(err),
      code: 'pdf_failed',
    };
  }
  const sha256 = createHash('sha256').update(pdf.bytes).digest('hex');
  const storagePath = `commercial-quotes/${input.quoteId}/${pdf.filename}`;
  const { error: uploadError } = await supabase.storage
    .from('email-attachments')
    .upload(storagePath, Buffer.from(pdf.bytes), {
      contentType: 'application/pdf',
      upsert: true,
    });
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
  if (!uploadError) {
    await supabase.from('commercial_quote_documents').insert({
      quote_id: input.quoteId,
      filename: pdf.filename,
      storage_path: storagePath,
      content_sha256: sha256,
      byte_size: pdf.bytes.byteLength,
      mime_type: 'application/pdf',
      created_by: by,
    });
  }

  const bodies = buildCommercialQuoteEmailBodies({
    referenceCode,
    contactName: snapshot.contactName,
    clientName: snapshot.clientName,
    validUntil: snapshot.validUntil,
  });

  // Transporte controlado: dry-run corporativo (PDF sí, Resend no).
  const forceDry = isCommercialQuoteEmailDryRunEnv();

  if (forceDry) {
    // PRE-05C: la simulación no cambia el estado comercial ni se registra como «sent».
    meta = appendEmailSend(meta, {
      at: new Date().toISOString(),
      to,
      status: 'simulated',
      error:
        'Simulación: PDF generado con plantilla corporativa; no se llamó a Resend.',
      by,
      providerId: `dry-run-${sha256.slice(0, 12)}`,
      dryRun: true,
    });
    await supabase
      .from('commercial_quotes')
      .update({
        internal_notes: serializeQuoteInternalMeta(meta),
        updated_by: by,
      })
      .eq('id', input.quoteId);
    revalidateQuotes();
    return { ok: true, emailStatus: 'simulated', to, dryRun: true };
  }

  const recipientGate = assertCorporateEmailRecipientsAllowed([to]);
  if (!recipientGate.ok) {
    meta = appendEmailSend(meta, {
      at: new Date().toISOString(),
      to,
      status: 'failed',
      error: recipientGate.error,
      by,
    });
    await supabase
      .from('commercial_quotes')
      .update({
        internal_notes: serializeQuoteInternalMeta(meta),
        updated_by: by,
      })
      .eq('id', input.quoteId);
    revalidateQuotes();
    return { ok: false, error: recipientGate.error, code: 'send_failed' };
  }

  const sendResult = await sendTransactionalEmail({
    to,
    subject: applyStagingEmailSubjectPrefix(bodies.subject),
    html: bodies.html,
    text: bodies.text,
    from: COMMERCIAL_QUOTE_EMAIL_FROM,
    attachments: [
      {
        filename: pdf.filename,
        content: pdfBytesToBase64(pdf.bytes),
      },
    ],
  });

  // Registrar en Emails > Enviados (best-effort tras Resend OK).
  // Si el claim/finalize falla: el correo ya salió; no se reintenta Resend
  // (idempotency key evita duplicar claim; no hay segundo envío).
  if (sendResult.ok) {
    try {
      const { data: claimData } = await supabase.rpc(
        'ff_corporate_email_claim_send_v1',
        {
          p_idempotency_key: `commercial-quote:${input.quoteId}:${sha256.slice(0, 16)}`,
          p_draft_id: null,
          p_template_slug: 'custom',
          p_subject: bodies.subject,
          p_html_body: bodies.html,
          p_text_body: bodies.text,
          p_recipient_email: to,
          p_recipient_name: snapshot.contactName || null,
          p_from_address: COMMERCIAL_QUOTE_EMAIL_FROM,
          p_reply_to: null,
          p_purpose: 'commercial',
          p_legal_basis: 'legitimate_interest_documented',
          p_payload_hash: sha256,
          p_dry_run: false,
          p_attachment_count: 1,
          p_confirmation_ack_at: new Date().toISOString(),
          p_from_key: 'comercial',
          p_cc_emails: [],
          p_bcc_emails: [],
        }
      );
      const claim = (claimData ?? {}) as { id?: string };
      if (claim.id) {
        await supabase.rpc('ff_corporate_email_finalize_send_v1', {
          p_send_id: claim.id,
          p_status: 'sent',
          p_provider_message_id: sendResult.id ?? null,
          p_error: null,
          p_provider_status: 'accepted',
        });
      }
    } catch (err) {
      console.warn('[commercial-quotes] email_sends register', err);
    }
  }

  if (!sendResult.ok) {
    meta = appendEmailSend(meta, {
      at: new Date().toISOString(),
      to,
      status: sendResult.code === 'not_configured' ? 'not_configured' : 'failed',
      error: sendResult.error,
      by,
    });
    await supabase
      .from('commercial_quotes')
      .update({
        internal_notes: serializeQuoteInternalMeta(meta),
        updated_by: by,
      })
      .eq('id', input.quoteId);
    revalidateQuotes();
    return {
      ok: false,
      code: sendResult.code,
      error: sendResult.error,
    };
  }

  meta = appendEmailSend(meta, {
    at: new Date().toISOString(),
    to,
    status: 'sent',
    providerId: sendResult.id ?? null,
    by,
  });

  const currentStatus = row.status as CommercialQuoteStatus;
  const updates: Record<string, unknown> = {
    internal_notes: serializeQuoteInternalMeta(meta),
    updated_by: by,
  };

  if (currentStatus === 'draft') {
    meta = appendStatusHistory(meta, {
      at: new Date().toISOString(),
      from: 'draft',
      to: 'sent',
      by,
      note: `Email enviado a ${to}`,
    });
    updates.internal_notes = serializeQuoteInternalMeta(meta);
    updates.status = 'sent';
  }

  const { error: updError } = await supabase
    .from('commercial_quotes')
    .update(updates)
    .eq('id', input.quoteId);

  if (updError) {
    console.error('[commercial-quotes] after-send', updError.code, updError.message);
  }

  revalidateQuotes();
  return { ok: true, emailStatus: 'sent', to };
}

async function invalidateQuotePdfCache(
  supabase: ReturnType<typeof createClient>,
  quoteId: string,
  internalNotes: string | null,
  actorId: string | null
) {
  const meta = parseQuoteInternalMeta(internalNotes);
  if (meta.pdfDocument) {
    meta.pdfDocument = null;
    await supabase
      .from('commercial_quotes')
      .update({
        internal_notes: serializeQuoteInternalMeta(meta),
        updated_by: actorId,
      })
      .eq('id', quoteId);
  }
  await supabase
    .from('commercial_quote_documents')
    .delete()
    .eq('quote_id', quoteId);
}

/**
 * Actualiza un presupuesto en borrador conservando la referencia.
 * Requiere migración 138 (inmutabilidad relajada en draft).
 */
export async function updateCommercialQuoteDraftAction(
  input: SaveCommercialQuoteFields & { quoteId: string }
): Promise<QuoteActionResult<{ quoteId: string; referenceCode: string }>> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const quoteId = input.quoteId?.trim();
  if (!quoteId) return { ok: false, error: 'Falta el presupuesto.' };

  const clientName = input.clientName.trim();
  const contactName = input.contactName.trim();
  const contactEmail = input.contactEmail.trim().toLowerCase();
  const pharmacyId = input.pharmacyId?.trim() || null;

  if (!clientName && !pharmacyId) {
    return {
      ok: false,
      error: 'Indica una farmacia o el nombre del cliente potencial.',
    };
  }
  if (!contactName) {
    return { ok: false, error: 'Indica la persona de contacto.' };
  }
  if (!contactEmail || !isValidEmail(contactEmail)) {
    return { ok: false, error: 'Indica un email de contacto válido.' };
  }
  const profile = await getCurrentProfile();
  const actorId = profile.profile?.id ?? null;
  const tariffLoad = await loadTariffConfigForSession();
  const config = tariffLoad.config;
  const tariffVersionId = await resolveCurrentTariffVersionId();
  if (!tariffVersionId) {
    return {
      ok: false,
      error: 'No hay una versión de tarifa vigente para asociar el presupuesto.',
    };
  }

  const supabase = createClient();
  const { data: existing, error: loadError } = await supabase
    .from('commercial_quotes')
    .select('id, status, reference_code, internal_notes')
    .eq('id', quoteId)
    .maybeSingle();

  if (loadError || !existing) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }
  if ((existing.status as string) !== 'draft') {
    return {
      ok: false,
      error:
        'Solo se pueden editar presupuestos en borrador. Crea una revisión si ya está enviado.',
    };
  }

  const pharmacyName = input.pharmacyName?.trim() || null;
  const resolvedClientName = clientName || pharmacyName || 'Cliente';
  const issuerRow = await loadCurrentIssuerProfile(supabase);
  const docInput = {
    config,
    clientName: resolvedClientName,
    contactName,
    contactEmail,
    pharmacyId,
    pharmacyName,
    planId: input.planId,
    interval: input.interval,
    cohortPricing: input.cohortPricing,
    kioskCount: input.kioskCount,
    onsiteInstallIncluded: input.onsiteInstallIncluded,
    pilotIncludesKiosk: input.pilotIncludesKiosk === true,
    priorPilot: input.priorPilot ?? 'none',
    notes: input.notes ?? null,
    validUntil: input.validUntil?.trim() || defaultValidUntilIso(),
    paymentMethod: input.paymentMethod || null,
    billingPeriodicity: input.billingPeriodicity ?? input.interval,
    recipientFiscal: input.recipientFiscal ?? null,
    issuer: issuerRow
      ? {
          commercialName: issuerRow.commercial_name,
          legalName: issuerRow.legal_name,
          taxId: issuerRow.tax_id,
          fiscalAddress: issuerRow.fiscal_address,
          billingEmail: issuerRow.billing_email,
        }
      : null,
  };

  const breakdown = buildQuoteBreakdown(docInput);
  const snapshot = buildCommercialQuoteSnapshot(docInput, breakdown);
  if (pharmacyId && (await pharmacyIsInternalTest(pharmacyId))) {
    markInternalTestSnapshot(snapshot);
  }
  const meta = appendStatusHistory(
    parseQuoteInternalMeta(existing.internal_notes as string | null),
    {
      at: new Date().toISOString(),
      from: 'draft',
      to: 'draft',
      by: actorId,
      note: 'Borrador actualizado desde el simulador (PDF anterior invalidado)',
    }
  );
  meta.pdfDocument = null;

  const { error: updError } = await supabase
    .from('commercial_quotes')
    .update({
      prospect_name: resolvedClientName,
      pharmacy_id: pharmacyId,
      commercial_sku_key: input.planId,
      billing_interval: input.interval,
      kiosk_count: breakdown.kioskCount,
      tariff_version_id: tariffVersionId,
      snapshot,
      one_time_net_cents: snapshot.breakdown.oneTimeNetCents,
      one_time_vat_cents: snapshot.breakdown.oneTimeVatCents,
      one_time_gross_cents: snapshot.breakdown.oneTimeGrossCents,
      recurring_net_cents: snapshot.breakdown.recurringNetCents,
      recurring_vat_cents: snapshot.breakdown.recurringVatCents,
      recurring_gross_cents: snapshot.breakdown.recurringGrossCents,
      first_year_net_cents: snapshot.breakdown.firstYearNetCents,
      first_year_vat_cents: snapshot.breakdown.firstYearVatCents,
      first_year_gross_cents: snapshot.breakdown.firstYearGrossCents,
      valid_until: snapshot.validUntil,
      notes: snapshot.notes,
      internal_notes: serializeQuoteInternalMeta(meta),
      updated_by: actorId,
    })
    .eq('id', quoteId)
    .eq('status', 'draft');

  if (updError) {
    console.error('[commercial-quotes] draft update', updError.code, updError.message);
    return {
      ok: false,
      error:
        updError.message?.includes('immutable') ||
        updError.code === '23514'
          ? 'No se pudo actualizar el borrador (¿migración 138 aplicada?).'
          : 'No se ha podido actualizar el borrador.',
    };
  }

  await supabase.from('commercial_quote_lines').delete().eq('quote_id', quoteId);
  const lines = buildCommercialQuoteLines(snapshot);
  if (lines.length > 0) {
    await supabase.from('commercial_quote_lines').insert(
      lines.map((l) => ({
        quote_id: quoteId,
        line_type: l.lineType,
        description: l.description,
        quantity: l.quantity,
        unit_cents: l.unitCents,
        line_net_cents: l.lineNetCents,
        sort_order: l.sortOrder,
        metadata: l.metadata ?? {},
      }))
    );
  }
  await invalidateQuotePdfCache(
    supabase,
    quoteId,
    existing.internal_notes as string | null,
    actorId
  );

  revalidateQuotes(quoteId);
  return {
    ok: true,
    quoteId,
    referenceCode: (existing.reference_code as string) || '',
  };
}

export async function duplicateCommercialQuoteAction(input: {
  quoteId: string;
}): Promise<QuoteActionResult<{ quoteId: string; referenceCode: string }>> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const supabase = createClient();
  const profile = await getCurrentProfile();
  const actorId = profile.profile?.id ?? null;

  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('*')
    .eq('id', input.quoteId)
    .maybeSingle();
  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }

  const referenceCode = makeReferenceCode();
  const snap = row.snapshot as CommercialQuoteSnapshot;
  const meta = appendStatusHistory(
    { v: 1, history: [], emailSends: [] },
    {
      at: new Date().toISOString(),
      from: null,
      to: 'draft',
      by: actorId,
      note: `Duplicado desde ${row.reference_code ?? input.quoteId}`,
    }
  );

  const { data: inserted, error: insError } = await supabase
    .from('commercial_quotes')
    .insert({
      reference_code: referenceCode,
      status: 'draft',
      prospect_name: row.prospect_name,
      pharmacy_id: row.pharmacy_id,
      commercial_sku_key: row.commercial_sku_key,
      billing_interval: row.billing_interval,
      kiosk_count: row.kiosk_count,
      tariff_version_id: row.tariff_version_id,
      snapshot: snap,
      one_time_net_cents: row.one_time_net_cents,
      one_time_vat_cents: row.one_time_vat_cents,
      one_time_gross_cents: row.one_time_gross_cents,
      recurring_net_cents: row.recurring_net_cents,
      recurring_vat_cents: row.recurring_vat_cents,
      recurring_gross_cents: row.recurring_gross_cents,
      first_year_net_cents: row.first_year_net_cents,
      first_year_vat_cents: row.first_year_vat_cents,
      first_year_gross_cents: row.first_year_gross_cents,
      currency: row.currency ?? 'EUR',
      valid_until: snap?.validUntil ?? row.valid_until,
      notes: row.notes,
      internal_notes: serializeQuoteInternalMeta(meta),
      revision_number: 1,
      supersedes_quote_id: null,
      created_by: actorId,
      updated_by: actorId,
    })
    .select('id')
    .maybeSingle();

  if (insError || !inserted?.id) {
    console.error('[commercial-quotes] duplicate', insError?.code, insError?.message);
    return { ok: false, error: 'No se ha podido duplicar el presupuesto.' };
  }

  revalidateQuotes(inserted.id as string);
  return {
    ok: true,
    quoteId: inserted.id as string,
    referenceCode,
  };
}

/**
 * Crea una revisión trazable desde un presupuesto enviado (nuevo borrador).
 * Conserva el original; no modifica aceptados.
 */
export async function createCommercialQuoteRevisionAction(input: {
  quoteId: string;
}): Promise<QuoteActionResult<{ quoteId: string; referenceCode: string }>> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const supabase = createClient();
  const profile = await getCurrentProfile();
  const actorId = profile.profile?.id ?? null;

  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('*')
    .eq('id', input.quoteId)
    .maybeSingle();
  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }

  const status = row.status as CommercialQuoteStatus;
  if (status === 'accepted') {
    return {
      ok: false,
      error: 'Un presupuesto aceptado no se revisa directamente. Duplica si necesitas una nueva oferta.',
    };
  }
  if (status === 'draft') {
    return {
      ok: false,
      error: 'El borrador se edita en el simulador; no hace falta una revisión.',
    };
  }
  if (status !== 'sent') {
    return {
      ok: false,
      error: `No se puede revisar un presupuesto en estado ${status}.`,
    };
  }

  const referenceCode = makeReferenceCode();
  const prevRev = Number(row.revision_number) || 1;
  const snap = row.snapshot as CommercialQuoteSnapshot;
  const meta = appendStatusHistory(
    { v: 1, history: [], emailSends: [] },
    {
      at: new Date().toISOString(),
      from: null,
      to: 'draft',
      by: actorId,
      note: `Revisión ${prevRev + 1} de ${row.reference_code ?? input.quoteId}`,
    }
  );

  const { data: inserted, error: insError } = await supabase
    .from('commercial_quotes')
    .insert({
      reference_code: referenceCode,
      status: 'draft',
      prospect_name: row.prospect_name,
      pharmacy_id: row.pharmacy_id,
      commercial_sku_key: row.commercial_sku_key,
      billing_interval: row.billing_interval,
      kiosk_count: row.kiosk_count,
      tariff_version_id: row.tariff_version_id,
      snapshot: snap,
      one_time_net_cents: row.one_time_net_cents,
      one_time_vat_cents: row.one_time_vat_cents,
      one_time_gross_cents: row.one_time_gross_cents,
      recurring_net_cents: row.recurring_net_cents,
      recurring_vat_cents: row.recurring_vat_cents,
      recurring_gross_cents: row.recurring_gross_cents,
      first_year_net_cents: row.first_year_net_cents,
      first_year_vat_cents: row.first_year_vat_cents,
      first_year_gross_cents: row.first_year_gross_cents,
      currency: row.currency ?? 'EUR',
      valid_until: snap?.validUntil ?? row.valid_until,
      notes: row.notes,
      internal_notes: serializeQuoteInternalMeta(meta),
      revision_number: prevRev + 1,
      supersedes_quote_id: row.id,
      created_by: actorId,
      updated_by: actorId,
    })
    .select('id')
    .maybeSingle();

  if (insError || !inserted?.id) {
    console.error('[commercial-quotes] revision', insError?.code, insError?.message);
    return {
      ok: false,
      error:
        insError?.message?.includes('supersedes') ||
        insError?.code === '42703'
          ? 'No se pudo crear la revisión (¿migración 138 aplicada?).'
          : 'No se ha podido crear la revisión.',
    };
  }

  revalidateQuotes(inserted.id as string);
  return {
    ok: true,
    quoteId: inserted.id as string,
    referenceCode,
  };
}

export async function deleteCommercialQuoteDraftAction(input: {
  quoteId: string;
}): Promise<QuoteActionResult> {
  const perm = await requireQuotesManage();
  if (!perm.ok) return perm;

  const supabase = createClient();
  const { data: row, error } = await supabase
    .from('commercial_quotes')
    .select('id, status, reference_code')
    .eq('id', input.quoteId)
    .maybeSingle();
  if (error || !row) {
    return { ok: false, error: 'Presupuesto no encontrado.' };
  }
  if ((row.status as string) !== 'draft') {
    return {
      ok: false,
      error: 'Solo se pueden eliminar borradores sin dependencias.',
    };
  }

  const { count: contractCount } = await supabase
    .from('commercial_contracts')
    .select('id', { count: 'exact', head: true })
    .eq('quote_id', input.quoteId);
  if ((contractCount ?? 0) > 0) {
    return {
      ok: false,
      error: 'El borrador tiene contratos asociados; anúlalo en lugar de eliminarlo.',
    };
  }

  await supabase.from('commercial_quote_lines').delete().eq('quote_id', input.quoteId);
  await supabase.from('commercial_quote_documents').delete().eq('quote_id', input.quoteId);
  const { error: delError } = await supabase
    .from('commercial_quotes')
    .delete()
    .eq('id', input.quoteId)
    .eq('status', 'draft');

  if (delError) {
    console.error('[commercial-quotes] delete', delError.code, delError.message);
    return { ok: false, error: 'No se ha podido eliminar el borrador.' };
  }

  revalidateQuotes();
  return { ok: true };
}
