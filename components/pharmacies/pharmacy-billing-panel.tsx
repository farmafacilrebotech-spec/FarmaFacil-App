'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Shield } from 'lucide-react';
import { toast } from 'sonner';

import {
  savePharmacyBillingProfileAction,
  registerBillingChangeRequestAction,
} from '@/app/(app)/farmacias/billing-actions';
import {
  createInvoiceDraftSimulationAction,
  voidInvoiceDraftAction,
} from '@/app/(app)/farmacias/invoice-draft-actions';
import {
  BILLING_PERIODICITY_LABELS,
  MANDATE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type PharmacyBillingFormInput,
  type PharmacyBillingProfile,
} from '@/lib/pharmacies/billing-profile';
import {
  buildBillingFormWithSuggestions,
  pendingRequiredBillingFields,
  type FieldSuggestion,
} from '@/lib/pharmacies/billing-suggestions';
import {
  formatAuditDateTime,
  type EnrichedBillingAuditEntry,
} from '@/lib/pharmacies/billing-audit-display';
import type { CommercialInvoiceDraftRow } from '@/lib/commercial/invoice-draft-queries';
import {
  INVOICE_DRAFT_KIND_LABELS,
  INVOICE_DRAFT_STATUS_LABELS,
  formatCentsEs,
} from '@/lib/commercial/invoice-drafts';
import { formatDate } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SuggestedField } from '@/components/pharmacies/suggested-field';

type PharmacySeed = {
  name: string;
  legal_name: string | null;
  cif: string | null;
  email: string | null;
  titular_full_name?: string | null;
  phone: string | null;
  address_line: string | null;
  postal_code: string | null;
  city: string | null;
  province: string | null;
  country: string;
};

function preserveScrollRefresh(router: ReturnType<typeof useRouter>) {
  const y = typeof window !== 'undefined' ? window.scrollY : 0;
  if (typeof window !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', 'facturacion');
    window.history.replaceState(
      null,
      '',
      `${url.pathname}?${url.searchParams.toString()}`
    );
  }
  router.refresh();
  window.setTimeout(() => {
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  }, 50);
  window.setTimeout(() => {
    window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
  }, 250);
}

export function PharmacyBillingPanel({
  pharmacyId,
  pharmacy,
  initialProfile,
  canRevealBank,
  canWrite,
  auditEntries,
  invoiceDrafts,
  issuerLegalComplete,
}: {
  pharmacyId: string;
  pharmacy: PharmacySeed;
  initialProfile: PharmacyBillingProfile;
  canRevealBank: boolean;
  canWrite: boolean;
  auditEntries: EnrichedBillingAuditEntry[];
  invoiceDrafts: CommercialInvoiceDraftRow[];
  issuerLegalComplete: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [revealBank, setRevealBank] = React.useState(false);
  const [suggestedKeys, setSuggestedKeys] = React.useState<
    Set<keyof PharmacyBillingFormInput>
  >(() => new Set());
  const [suggestions, setSuggestions] = React.useState<
    Partial<Record<keyof PharmacyBillingFormInput, FieldSuggestion>>
  >({});
  const [form, setForm] = React.useState<PharmacyBillingFormInput>(() => {
    const built = buildBillingFormWithSuggestions({
      profile: initialProfile,
      pharmacy,
      revealBank: false,
    });
    return built.form;
  });

  const profileKey = `${initialProfile.id ?? 'new'}:${initialProfile.updatedAt ?? ''}`;

  React.useEffect(() => {
    const built = buildBillingFormWithSuggestions({
      profile: initialProfile,
      pharmacy,
      revealBank: false,
    });
    setForm(built.form);
    setSuggestedKeys(new Set(built.suggestedKeys));
    setSuggestions(built.suggestions);
    setRevealBank(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync on server profile reload
  }, [profileKey, pharmacyId]);

  function setField<K extends keyof PharmacyBillingFormInput>(
    key: K,
    value: PharmacyBillingFormInput[K]
  ) {
    setForm((p) => ({ ...p, [key]: value }));
    setSuggestedKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  function isSuggested(key: keyof PharmacyBillingFormInput): boolean {
    return suggestedKeys.has(key);
  }

  function sourceOf(key: keyof PharmacyBillingFormInput): string | undefined {
    return suggestions[key]?.sourceLabel;
  }

  const pending = pendingRequiredBillingFields(form);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canWrite || busy) return;
    setBusy(true);
    try {
      const r = await savePharmacyBillingProfileAction({
        pharmacyId,
        form: {
          ...form,
          bankIban: revealBank || form.bankIban ? form.bankIban : '',
        },
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setSuggestedKeys(new Set());
      toast.success('Datos de facturación guardados. Historial actualizado.');
      preserveScrollRefresh(router);
    } finally {
      setBusy(false);
    }
  }

  async function onOwnerRequest() {
    if (!canWrite || busy) return;
    setBusy(true);
    try {
      const r = await registerBillingChangeRequestAction({
        pharmacyId,
        requested: {
          legalName: form.legalName,
          taxId: form.taxId,
          billingEmail: form.billingEmail,
          bankHolder: form.bankHolder,
        },
        note: form.reason || 'Cambio solicitado (registro SA)',
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(
        'Solicitud registrada. No se aplicó el cambio; revisa el historial.'
      );
      preserveScrollRefresh(router);
    } finally {
      setBusy(false);
    }
  }

  async function simulate(kind: 'recurring' | 'initial' | 'kiosk_fee') {
    if (!canWrite || busy) return;
    setBusy(true);
    try {
      const r = await createInvoiceDraftSimulationAction({
        pharmacyId,
        draftKind: kind,
        periodStart: new Date().toISOString().slice(0, 10),
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success('Borrador de factura simulado (sin cobro ni emisión).');
      preserveScrollRefresh(router);
    } finally {
      setBusy(false);
    }
  }

  async function voidDraft(draftId: string) {
    if (!canWrite || busy) return;
    setBusy(true);
    try {
      const r = await voidInvoiceDraftAction({ pharmacyId, draftId });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success('Borrador anulado.');
      preserveScrollRefresh(router);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {!issuerLegalComplete ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
          Datos del emisor incompletos en Sistema → Configuración →{' '}
          <Link href="/configuracion/emisor" className="font-medium underline">
            Datos del emisor
          </Link>
          . Se permiten borradores; la firma y la emisión definitiva quedan
          bloqueadas.
        </p>
      ) : null}

      {pending.length > 0 ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
          <p className="font-medium text-foreground">
            Campos obligatorios pendientes para contrato / facturación
          </p>
          <ul className="mt-1 list-inside list-disc text-muted-foreground">
            {pending.map((p) => (
              <li key={String(p.key)}>{p.label}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            Los valores en turquesa son sugerencias desde General: editables, no
            verificados.
          </p>
        </div>
      ) : null}

      <form onSubmit={(e) => void onSave(e)} className="space-y-8">
        <Section title="Datos comerciales y del establecimiento">
          <div className="grid gap-3 sm:grid-cols-2">
            <SuggestedField
              label="Nombre comercial"
              value={form.commercialName}
              onChange={(v) => setField('commercialName', v)}
              disabled={!canWrite}
              suggested={isSuggested('commercialName')}
              sourceLabel={sourceOf('commercialName')}
            />
            <SuggestedField
              label="Teléfono administración"
              value={form.adminPhone}
              onChange={(v) => setField('adminPhone', v)}
              disabled={!canWrite}
              suggested={isSuggested('adminPhone')}
              sourceLabel={sourceOf('adminPhone')}
            />
            <SuggestedField
              label="Contacto administración"
              value={form.adminContactName}
              onChange={(v) => setField('adminContactName', v)}
              disabled={!canWrite}
              suggested={isSuggested('adminContactName')}
              sourceLabel={sourceOf('adminContactName')}
            />
            <SuggestedField
              label="Email administración"
              value={form.adminEmail}
              onChange={(v) => setField('adminEmail', v)}
              disabled={!canWrite}
              suggested={isSuggested('adminEmail')}
              sourceLabel={sourceOf('adminEmail')}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SuggestedField
              label="Dirección comercial (establecimiento)"
              value={form.establishmentAddressLine}
              onChange={(v) => setField('establishmentAddressLine', v)}
              disabled={!canWrite}
              className="sm:col-span-2"
              suggested={isSuggested('establishmentAddressLine')}
              sourceLabel={sourceOf('establishmentAddressLine')}
              required
            />
            <SuggestedField
              label="CP"
              value={form.establishmentPostalCode}
              onChange={(v) => setField('establishmentPostalCode', v)}
              disabled={!canWrite}
              suggested={isSuggested('establishmentPostalCode')}
              sourceLabel={sourceOf('establishmentPostalCode')}
            />
            <SuggestedField
              label="Ciudad"
              value={form.establishmentCity}
              onChange={(v) => setField('establishmentCity', v)}
              disabled={!canWrite}
              suggested={isSuggested('establishmentCity')}
              sourceLabel={sourceOf('establishmentCity')}
            />
            <SuggestedField
              label="Provincia"
              value={form.establishmentProvince}
              onChange={(v) => setField('establishmentProvince', v)}
              disabled={!canWrite}
              suggested={isSuggested('establishmentProvince')}
              sourceLabel={sourceOf('establishmentProvince')}
            />
            <SuggestedField
              label="País"
              value={form.establishmentCountry}
              onChange={(v) => setField('establishmentCountry', v)}
              disabled={!canWrite}
              suggested={isSuggested('establishmentCountry')}
              sourceLabel={sourceOf('establishmentCountry')}
            />
          </div>
        </Section>

        <Section title="Razón social y NIF/CIF">
          <div className="grid gap-3 sm:grid-cols-2">
            <SuggestedField
              label="Razón social"
              value={form.legalName}
              onChange={(v) => setField('legalName', v)}
              disabled={!canWrite}
              suggested={isSuggested('legalName')}
              sourceLabel={sourceOf('legalName')}
              required
            />
            <SuggestedField
              label="NIF / CIF"
              value={form.taxId}
              onChange={(v) => setField('taxId', v)}
              disabled={!canWrite}
              suggested={isSuggested('taxId')}
              sourceLabel={sourceOf('taxId')}
              required
            />
            <div className="space-y-1.5">
              <Label>Tipo de titular</Label>
              <Select
                value={form.holderType || 'none'}
                onValueChange={(v) =>
                  setField(
                    'holderType',
                    v === 'none' ? '' : (v as 'individual' | 'company')
                  )
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  <SelectItem value="individual">Persona física</SelectItem>
                  <SelectItem value="company">Persona jurídica</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </Section>

        <Section title="Domicilio fiscal y dirección de facturación">
          <p className="text-xs text-muted-foreground">
            La dirección comercial del establecimiento y el domicilio fiscal son
            independientes hasta que confirmes que coinciden.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.fiscalSameAsEstablishment}
              onChange={(e) =>
                setField('fiscalSameAsEstablishment', e.target.checked)
              }
              disabled={!canWrite}
            />
            Domicilio fiscal = establecimiento
          </label>
          {!form.fiscalSameAsEstablishment ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <SuggestedField
                label="Domicilio fiscal"
                value={form.fiscalAddressLine}
                onChange={(v) => setField('fiscalAddressLine', v)}
                disabled={!canWrite}
                className="sm:col-span-2"
              />
              <SuggestedField
                label="CP fiscal"
                value={form.fiscalPostalCode}
                onChange={(v) => setField('fiscalPostalCode', v)}
                disabled={!canWrite}
              />
              <SuggestedField
                label="Ciudad fiscal"
                value={form.fiscalCity}
                onChange={(v) => setField('fiscalCity', v)}
                disabled={!canWrite}
              />
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.billingSameAsFiscal}
              onChange={(e) => setField('billingSameAsFiscal', e.target.checked)}
              disabled={!canWrite}
            />
            Dirección de facturación = domicilio fiscal
          </label>
          {!form.billingSameAsFiscal ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <SuggestedField
                label="Dirección facturación"
                value={form.billingAddressLine}
                onChange={(v) => setField('billingAddressLine', v)}
                disabled={!canWrite}
                className="sm:col-span-2"
              />
              <SuggestedField
                label="CP facturación"
                value={form.billingPostalCode}
                onChange={(v) => setField('billingPostalCode', v)}
                disabled={!canWrite}
              />
              <SuggestedField
                label="Ciudad facturación"
                value={form.billingCity}
                onChange={(v) => setField('billingCity', v)}
                disabled={!canWrite}
              />
            </div>
          ) : null}
        </Section>

        <Section title="Correo de facturación">
          <SuggestedField
            label="Email de facturación"
            value={form.billingEmail}
            onChange={(v) => setField('billingEmail', v)}
            disabled={!canWrite}
            suggested={isSuggested('billingEmail')}
            sourceLabel={sourceOf('billingEmail')}
            required
          />
          <p className="text-xs text-muted-foreground">
            No se copia del contacto público ni del email de acceso del titular.
            Puedes escribirlo y editarlo aquí.
          </p>
        </Section>

        <Section title="Representante legal">
          <div className="grid gap-3 sm:grid-cols-3">
            <SuggestedField
              label="Nombre"
              value={form.representativeName}
              onChange={(v) => setField('representativeName', v)}
              disabled={!canWrite}
              suggested={isSuggested('representativeName')}
              sourceLabel={sourceOf('representativeName')}
              required
            />
            <SuggestedField
              label="NIF"
              value={form.representativeNif}
              onChange={(v) => setField('representativeNif', v)}
              disabled={!canWrite}
              required
            />
            <SuggestedField
              label="Cargo"
              value={form.representativeTitle}
              onChange={(v) => setField('representativeTitle', v)}
              disabled={!canWrite}
              required
            />
          </div>
        </Section>

        <Section title="Cuenta bancaria y domiciliación">
          <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
            <Shield className="h-3.5 w-3.5" />
            IBAN enmascarado. Solo SuperAdmin con permiso de escritura puede
            revelar y editar. No se ejecuta domiciliación real.
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <SuggestedField
              label="Titular de la cuenta"
              value={form.bankHolder}
              onChange={(v) => setField('bankHolder', v)}
              disabled={!canWrite}
            />
            <div className="space-y-1.5">
              <Label>IBAN</Label>
              {canRevealBank && revealBank ? (
                <Input
                  value={form.bankIban}
                  onChange={(e) => setField('bankIban', e.target.value)}
                  disabled={!canWrite}
                  autoComplete="off"
                />
              ) : (
                <Input
                  value={initialProfile.bankIbanMasked ?? '—'}
                  readOnly
                  disabled
                />
              )}
              {canRevealBank ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7 px-2 text-xs"
                  onClick={() => {
                    setRevealBank((v) => {
                      const next = !v;
                      if (next && initialProfile.bankIban) {
                        setField('bankIban', initialProfile.bankIban);
                      }
                      return next;
                    });
                  }}
                >
                  {revealBank ? 'Ocultar IBAN' : 'Revelar IBAN'}
                </Button>
              ) : null}
            </div>
            <SuggestedField
              label="Entidad"
              value={form.bankEntity}
              onChange={(v) => setField('bankEntity', v)}
              disabled={!canWrite}
            />
            <SuggestedField
              label="BIC"
              value={form.bankBic}
              onChange={(v) => setField('bankBic', v)}
              disabled={!canWrite}
            />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Forma de pago</Label>
              <Select
                value={form.paymentMethod || 'none'}
                onValueChange={(v) =>
                  setField(
                    'paymentMethod',
                    v === 'none'
                      ? ''
                      : (v as PharmacyBillingFormInput['paymentMethod'])
                  )
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lab]) => (
                    <SelectItem key={k} value={k}>
                      {lab}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Periodicidad de facturación</Label>
              <Select
                value={form.billingPeriodicity || 'none'}
                onValueChange={(v) =>
                  setField(
                    'billingPeriodicity',
                    v === 'none'
                      ? ''
                      : (v as PharmacyBillingFormInput['billingPeriodicity'])
                  )
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {Object.entries(BILLING_PERIODICITY_LABELS).map(([k, lab]) => (
                    <SelectItem key={k} value={k}>
                      {lab}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Estado domiciliación</Label>
              <Select
                value={form.mandateStatus || 'none'}
                onValueChange={(v) =>
                  setField(
                    'mandateStatus',
                    v as PharmacyBillingFormInput['mandateStatus']
                  )
                }
                disabled={!canWrite}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(MANDATE_STATUS_LABELS).map(([k, lab]) => (
                    <SelectItem key={k} value={k}>
                      {lab}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <SuggestedField
              label="Referencia mandato"
              value={form.mandateReference}
              onChange={(v) => setField('mandateReference', v)}
              disabled={!canWrite}
            />
            <SuggestedField
              label="Datos bancarios vigentes desde"
              value={form.bankDataEffectiveAt}
              onChange={(v) => setField('bankDataEffectiveAt', v)}
              disabled={!canWrite}
              placeholder="AAAA-MM-DD"
            />
          </div>
        </Section>

        <Section title="Notas y motivo del cambio">
          <div className="space-y-1.5">
            <Label>Notas internas</Label>
            <Textarea
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
              rows={2}
              disabled={!canWrite}
            />
          </div>
          <SuggestedField
            label="Motivo (auditoría)"
            value={form.reason}
            onChange={(v) => setField('reason', v)}
            disabled={!canWrite}
            placeholder="p. ej. corrección NIF tras validación"
          />
        </Section>

        {canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando…
                </>
              ) : (
                'Guardar (aplica SuperAdmin)'
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void onOwnerRequest()}
            >
              Registrar solicitud propietario
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Solo lectura. La aplicación de cambios corresponde a SuperAdmin.
          </p>
        )}
      </form>

      <Section title="Historial de cambios">
        {auditEntries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin cambios registrados.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {auditEntries.map((e) => (
              <li key={e.id} className="space-y-2 px-3 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {e.kind === 'owner_request'
                      ? 'Solicitud del propietario (sin aplicar)'
                      : 'Cambio aplicado por SuperAdmin'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatAuditDateTime(e.changedAt)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {e.actorDisplayName}
                  </span>
                  {e.actorEmail ? ` · ${e.actorEmail}` : ''}
                  {e.actorRole ? ` · ${e.actorRole}` : ''}
                  {e.actorIdShort
                    ? ` · id ${e.actorIdShort}…`
                    : ''}
                </p>
                <p className="text-xs text-muted-foreground">
                  Motivo: {e.reason ?? '—'}
                  {e.effectiveAt
                    ? ` · Efectivo: ${formatAuditDateTime(e.effectiveAt)}`
                    : ' · Sin fecha efectiva (solicitud)'}
                </p>
                {e.changes.length > 0 ? (
                  <ul className="mt-1 space-y-1 rounded-md bg-muted/40 px-2 py-1.5 text-xs">
                    {e.changes.map((c) => (
                      <li key={c.field}>
                        <span className="font-medium">{c.label}:</span>{' '}
                        <span className="text-muted-foreground">{c.before}</span>
                        {' → '}
                        <span>{c.after}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Sin detalle de campos (alta o solicitud).
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Facturación SaaS (simulación)">
        <p className="text-sm text-muted-foreground">
          Borradores a partir del presupuesto aceptado. Sin emisión fiscal ni
          cobros.
        </p>
        {canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void simulate('recurring')}
            >
              Simular cuota recurrente
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void simulate('initial')}
            >
              Simular pago inicial
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void simulate('kiosk_fee')}
            >
              Simular cuota kiosko
            </Button>
          </div>
        ) : null}
        {invoiceDrafts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sin borradores de factura todavía.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {invoiceDrafts.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {INVOICE_DRAFT_KIND_LABELS[d.draftKind] ?? d.draftKind} ·{' '}
                    {INVOICE_DRAFT_STATUS_LABELS[d.lifecycleStatus]}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {d.periodStart ?? '—'}
                    {d.periodEnd ? ` → ${d.periodEnd}` : ''} ·{' '}
                    {formatCentsEs(d.totalCents)} · {formatDate(d.createdAt)}
                  </p>
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
                    BORRADOR / SIMULACIÓN — no es factura
                  </p>
                </div>
                {canWrite && d.lifecycleStatus !== 'void' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void voidDraft(d.id)}
                  >
                    Anular
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-soft">
      <h3 className="text-sm font-semibold tracking-tight text-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}
