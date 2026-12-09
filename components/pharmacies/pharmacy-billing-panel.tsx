'use client';

import * as React from 'react';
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
  emptyBillingForm,
  profileToForm,
  type PharmacyBillingAuditEntry,
  type PharmacyBillingFormInput,
  type PharmacyBillingProfile,
} from '@/lib/pharmacies/billing-profile';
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

type PharmacySeed = {
  name: string;
  legal_name: string | null;
  cif: string | null;
  email: string | null;
  phone: string | null;
  address_line: string | null;
  postal_code: string | null;
  city: string | null;
  province: string | null;
  country: string;
};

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
  auditEntries: PharmacyBillingAuditEntry[];
  invoiceDrafts: CommercialInvoiceDraftRow[];
  issuerLegalComplete: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [revealBank, setRevealBank] = React.useState(false);
  const [form, setForm] = React.useState<PharmacyBillingFormInput>(() =>
    initialProfile.id
      ? profileToForm(initialProfile, { revealBank: false })
      : emptyBillingForm(pharmacy)
  );

  function set<K extends keyof PharmacyBillingFormInput>(
    key: K,
    value: PharmacyBillingFormInput[K]
  ) {
    setForm((p) => ({ ...p, [key]: value }));
  }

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
      toast.success('Datos de facturación guardados. Historial actualizado.');
      router.refresh();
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
      router.refresh();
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
      router.refresh();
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
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {!issuerLegalComplete ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
          Datos del emisor incompletos en Sistema → Configuración → Datos del
          emisor. Se permiten borradores; la firma y la emisión definitiva
          quedan bloqueadas.
        </p>
      ) : null}

      <form onSubmit={(e) => void onSave(e)} className="space-y-8">
        <Section title="Datos comerciales y del establecimiento">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Nombre comercial"
              value={form.commercialName}
              onChange={(v) => set('commercialName', v)}
              disabled={!canWrite}
            />
            <Field
              label="Teléfono administración"
              value={form.adminPhone}
              onChange={(v) => set('adminPhone', v)}
              disabled={!canWrite}
            />
            <Field
              label="Contacto administración"
              value={form.adminContactName}
              onChange={(v) => set('adminContactName', v)}
              disabled={!canWrite}
            />
            <Field
              label="Email administración"
              value={form.adminEmail}
              onChange={(v) => set('adminEmail', v)}
              disabled={!canWrite}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Dirección establecimiento"
              value={form.establishmentAddressLine}
              onChange={(v) => set('establishmentAddressLine', v)}
              disabled={!canWrite}
              className="sm:col-span-2"
            />
            <Field
              label="CP"
              value={form.establishmentPostalCode}
              onChange={(v) => set('establishmentPostalCode', v)}
              disabled={!canWrite}
            />
            <Field
              label="Ciudad"
              value={form.establishmentCity}
              onChange={(v) => set('establishmentCity', v)}
              disabled={!canWrite}
            />
            <Field
              label="Provincia"
              value={form.establishmentProvince}
              onChange={(v) => set('establishmentProvince', v)}
              disabled={!canWrite}
            />
            <Field
              label="País"
              value={form.establishmentCountry}
              onChange={(v) => set('establishmentCountry', v)}
              disabled={!canWrite}
            />
          </div>
        </Section>

        <Section title="Razón social y NIF/CIF">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Razón social"
              value={form.legalName}
              onChange={(v) => set('legalName', v)}
              disabled={!canWrite}
            />
            <Field
              label="NIF / CIF"
              value={form.taxId}
              onChange={(v) => set('taxId', v)}
              disabled={!canWrite}
            />
            <div className="space-y-1.5">
              <Label>Tipo de titular</Label>
              <Select
                value={form.holderType || 'none'}
                onValueChange={(v) =>
                  set(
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
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.fiscalSameAsEstablishment}
              onChange={(e) =>
                set('fiscalSameAsEstablishment', e.target.checked)
              }
              disabled={!canWrite}
            />
            Domicilio fiscal = establecimiento
          </label>
          {!form.fiscalSameAsEstablishment ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Domicilio fiscal"
                value={form.fiscalAddressLine}
                onChange={(v) => set('fiscalAddressLine', v)}
                disabled={!canWrite}
                className="sm:col-span-2"
              />
              <Field
                label="CP fiscal"
                value={form.fiscalPostalCode}
                onChange={(v) => set('fiscalPostalCode', v)}
                disabled={!canWrite}
              />
              <Field
                label="Ciudad fiscal"
                value={form.fiscalCity}
                onChange={(v) => set('fiscalCity', v)}
                disabled={!canWrite}
              />
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.billingSameAsFiscal}
              onChange={(e) => set('billingSameAsFiscal', e.target.checked)}
              disabled={!canWrite}
            />
            Dirección de facturación = domicilio fiscal
          </label>
          {!form.billingSameAsFiscal ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Dirección facturación"
                value={form.billingAddressLine}
                onChange={(v) => set('billingAddressLine', v)}
                disabled={!canWrite}
                className="sm:col-span-2"
              />
              <Field
                label="CP facturación"
                value={form.billingPostalCode}
                onChange={(v) => set('billingPostalCode', v)}
                disabled={!canWrite}
              />
              <Field
                label="Ciudad facturación"
                value={form.billingCity}
                onChange={(v) => set('billingCity', v)}
                disabled={!canWrite}
              />
            </div>
          ) : null}
        </Section>

        <Section title="Correo de facturación">
          <Field
            label="Email de facturación"
            value={form.billingEmail}
            onChange={(v) => set('billingEmail', v)}
            disabled={!canWrite}
          />
        </Section>

        <Section title="Representante legal">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label="Nombre"
              value={form.representativeName}
              onChange={(v) => set('representativeName', v)}
              disabled={!canWrite}
            />
            <Field
              label="NIF"
              value={form.representativeNif}
              onChange={(v) => set('representativeNif', v)}
              disabled={!canWrite}
            />
            <Field
              label="Cargo"
              value={form.representativeTitle}
              onChange={(v) => set('representativeTitle', v)}
              disabled={!canWrite}
            />
          </div>
        </Section>

        <Section title="Cuenta bancaria y domiciliación">
          <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
            <Shield className="h-3.5 w-3.5" />
            IBAN enmascarado. Solo SuperAdmin con permiso de escritura puede
            revelar y editar.
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Titular de la cuenta"
              value={form.bankHolder}
              onChange={(v) => set('bankHolder', v)}
              disabled={!canWrite}
            />
            <div className="space-y-1.5">
              <Label>IBAN</Label>
              {canRevealBank && revealBank ? (
                <Input
                  value={form.bankIban}
                  onChange={(e) => set('bankIban', e.target.value)}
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
                        set('bankIban', initialProfile.bankIban);
                      }
                      return next;
                    });
                  }}
                >
                  {revealBank ? 'Ocultar IBAN' : 'Revelar IBAN'}
                </Button>
              ) : null}
            </div>
            <Field
              label="Entidad"
              value={form.bankEntity}
              onChange={(v) => set('bankEntity', v)}
              disabled={!canWrite}
            />
            <Field
              label="BIC"
              value={form.bankBic}
              onChange={(v) => set('bankBic', v)}
              disabled={!canWrite}
            />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Forma de pago</Label>
              <Select
                value={form.paymentMethod || 'none'}
                onValueChange={(v) =>
                  set(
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
                  set(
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
                  set(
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
            <Field
              label="Referencia mandato"
              value={form.mandateReference}
              onChange={(v) => set('mandateReference', v)}
              disabled={!canWrite}
            />
            <Field
              label="Datos bancarios vigentes desde"
              value={form.bankDataEffectiveAt}
              onChange={(v) => set('bankDataEffectiveAt', v)}
              disabled={!canWrite}
              placeholder="AAAA-MM-DD"
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Estado actual:{' '}
            {MANDATE_STATUS_LABELS[form.mandateStatus || 'none'] ?? '—'}. No se
            ejecuta domiciliación ni cargo real desde esta pantalla.
          </p>
        </Section>

        <Section title="Notas y motivo del cambio">
          <div className="space-y-1.5">
            <Label>Notas internas</Label>
            <Textarea
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              rows={2}
              disabled={!canWrite}
            />
          </div>
          <Field
            label="Motivo (auditoría)"
            value={form.reason}
            onChange={(v) => set('reason', v)}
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
              <li key={e.id} className="px-3 py-2 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {e.reason?.startsWith('solicitud_propietario')
                      ? 'Solicitud (sin aplicar)'
                      : 'Cambio aplicado'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(e.changedAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {e.reason ?? '—'} · usuario {e.changedBy?.slice(0, 8) ?? '—'}
                  {e.effectiveAt
                    ? ` · efectivo ${formatDate(e.effectiveAt)}`
                    : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Facturación SaaS (simulación)">
        <p className="text-sm text-muted-foreground">
          Borradores a partir del presupuesto aceptado. Cuotas, descuentos por
          anualidad, implantaciones compensadas y kiosko independientes. PDF /
          vista marcados como borrador. Sin emisión fiscal ni cobros.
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
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {INVOICE_DRAFT_KIND_LABELS[d.draftKind] ?? d.draftKind} ·{' '}
                    {INVOICE_DRAFT_STATUS_LABELS[d.lifecycleStatus]}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {d.periodStart ?? '—'}
                    {d.periodEnd ? ` → ${d.periodEnd}` : ''} ·{' '}
                    {formatCentsEs(d.totalCents)} (IVA incl.) ·{' '}
                    {formatDate(d.createdAt)}
                    {d.missingFields.length
                      ? ` · pendientes: ${d.missingFields.join(', ')}`
                      : ''}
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

function Field({
  label,
  value,
  onChange,
  disabled,
  className,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ''}`}>
      <Label>{label}</Label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder}
      />
    </div>
  );
}
