'use client';

import * as React from 'react';
import { Loader2, Save, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import {
  applyBps,
  calculateQuote,
  buildCommercialYearProjection,
  getPlan,
  formatCentsEur,
  formatBpsPercent,
  KIOSK_USAGE_FEE_LABEL_ES,
  TARIFF_REVISION_NOTE_ES,
  type BillingInterval,
  type CommercialPlanId,
  type CommercialTariffConfig,
  type SelectableCommercialOffer,
} from '@/lib/tarifas';
import type {
  CommercialQuoteListItem,
  CommercialQuotePaymentMethod,
  QuotePharmacyOption,
  QuoteSnapshotPartyFiscal,
} from '@/lib/commercial/quote-types';
import { defaultValidUntilIso } from '@/lib/commercial/quote-document';
import {
  contractQuoteAfterPilot,
  pilotOpening,
  settlePilot,
  type PilotScope,
} from '@/lib/commercial/pilot-economics';
import {
  filterQuotePharmacies,
  resolveSuggestedValue,
  suggestionsFromPharmacyOption,
} from '@/lib/commercial/quote-suggestions';
import { saveCommercialQuoteAction } from '@/app/(app)/tarifas/quote-actions';
import { getOptionalQuoteAction } from '@/components/tarifas/quote-optional-actions';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  SUGGESTED_CLASS,
  SuggestedField,
} from '@/components/pharmacies/suggested-field';
import { cn } from '@/lib/utils';

const PAYMENT_METHOD_OPTIONS: Array<{
  value: CommercialQuotePaymentMethod;
  label: string;
}> = [
  { value: 'transfer', label: 'Transferencia' },
  { value: 'direct_debit', label: 'Domiciliación' },
  { value: 'card', label: 'Tarjeta' },
  { value: 'other', label: 'Otra' },
];

const MAX_PHARMACY_RESULTS = 40;

function asPaymentMethod(v: string | null | undefined): string {
  return PAYMENT_METHOD_OPTIONS.some((o) => o.value === v) ? (v as string) : '';
}

function asPeriodicity(v: string | null | undefined): '' | 'monthly' | 'annual' {
  return v === 'monthly' || v === 'annual' ? v : '';
}

type TouchedKey =
  | 'clientName'
  | 'contactName'
  | 'contactEmail'
  | 'paymentMethod'
  | 'billingPeriodicity';

const NO_TOUCHED: Record<TouchedKey, boolean> = {
  clientName: false,
  contactName: false,
  contactEmail: false,
  paymentMethod: false,
  billingPeriodicity: false,
};

/**
 * Simulador + alta/edición de presupuesto.
 *
 * Los campos de cliente/contacto/pago se resuelven como
 * manual (tocado) > guardado en el presupuesto > sugerido de la farmacia.
 * Al cambiar de farmacia se descartan valores manuales y sugerencias de la
 * anterior (no se arrastra «María» de otro presupuesto).
 *
 * El padre debe montar este componente con `key` distinto cuando cambien
 * `initialPharmacyId` / `editQuote` para reiniciar el formulario.
 */
export function SimulatorPanel({
  config,
  pharmacies = [],
  canSaveQuotes = false,
  onQuoteSaved,
  initialPharmacyId = null,
  editQuote = null,
}: {
  config: CommercialTariffConfig;
  pharmacies?: QuotePharmacyOption[];
  canSaveQuotes?: boolean;
  onQuoteSaved?: (quoteId: string) => void;
  initialPharmacyId?: string | null;
  editQuote?: CommercialQuoteListItem | null;
  /** @deprecated La rentabilidad interna ya no se muestra en esta pantalla. */
  canViewInternalCosts?: boolean;
}) {
  const router = useRouter();
  const lock = React.useRef(false);
  const editSnap = editQuote?.snapshot ?? null;
  const isEditingDraft = editQuote?.status === 'draft';
  const isRevisionOfSent = Boolean(editQuote) && !isEditingDraft;

  const [pharmacyId, setPharmacyId] = React.useState<string>(() => {
    const wanted = editQuote?.pharmacyId ?? initialPharmacyId ?? null;
    return wanted && pharmacies.some((p) => p.id === wanted) ? wanted : 'none';
  });
  const [pharmacyQuery, setPharmacyQuery] = React.useState('');
  const [pickerOpen, setPickerOpen] = React.useState(
    () => !(editQuote?.pharmacyId ?? initialPharmacyId)
  );

  // Valores manuales + flag «tocado» (el usuario escribió o limpió el campo).
  const [manual, setManual] = React.useState<Record<TouchedKey, string>>(() => ({
    clientName: '',
    contactName: '',
    contactEmail: '',
    paymentMethod: '',
    billingPeriodicity: '',
  }));
  const [touched, setTouched] =
    React.useState<Record<TouchedKey, boolean>>(NO_TOUCHED);

  const [planId, setPlanId] = React.useState<CommercialPlanId>(
    (editSnap?.planId as CommercialPlanId | undefined) ?? 'general'
  );
  const [interval, setInterval] = React.useState<BillingInterval>(
    editSnap?.interval ?? 'monthly'
  );
  const [offer, setOffer] = React.useState<SelectableCommercialOffer>(
    editSnap?.cohortPricing === 'launch_2027' ? 'launch_2027' : 'normal'
  );
  const [kioskCount, setKioskCount] = React.useState(editSnap?.kioskCount ?? 1);
  const [pilotIncludesKiosk, setPilotIncludesKiosk] = React.useState(
    editSnap?.pilotSettlement?.scope === 'app_kiosk'
  );
  const [priorPilot, setPriorPilot] = React.useState<
    'none' | PilotScope
  >(editSnap?.pilotSettlement?.kind === 'conversion'
    ? editSnap.pilotSettlement.scope
    : 'none');
  const [onsiteIncluded, setOnsiteIncluded] = React.useState(
    editSnap?.onsiteInstallIncluded ?? false
  );
  const [serviceStart, setServiceStart] = React.useState('2027-01-01');
  const [notes, setNotes] = React.useState(editSnap?.notes ?? '');
  const [validUntil, setValidUntil] = React.useState(
    editSnap?.validUntil ?? editQuote?.validUntil ?? defaultValidUntilIso()
  );
  const [saving, setSaving] = React.useState(false);

  const plan = getPlan(config, planId);
  const isPilot = planId === 'pilot';
  const selectedPharmacy =
    pharmacyId !== 'none'
      ? pharmacies.find((p) => p.id === pharmacyId) ?? null
      : null;

  // Los valores guardados solo valen para la misma farmacia del presupuesto editado.
  const savedApplies =
    Boolean(editQuote) &&
    (editQuote?.pharmacyId ?? null) === (selectedPharmacy?.id ?? null);

  const suggestions = React.useMemo(
    () => suggestionsFromPharmacyOption(selectedPharmacy),
    [selectedPharmacy]
  );

  const clientField = resolveSuggestedValue({
    saved: savedApplies ? editSnap?.clientName ?? '' : '',
    suggestion: suggestions.clientName,
    touched: touched.clientName,
    manual: manual.clientName,
  });
  const contactNameField = resolveSuggestedValue({
    saved: savedApplies ? editSnap?.contactName ?? '' : '',
    suggestion: suggestions.contactName,
    touched: touched.contactName,
    manual: manual.contactName,
  });
  const contactEmailField = resolveSuggestedValue({
    saved: savedApplies ? editSnap?.contactEmail ?? '' : '',
    suggestion: suggestions.contactEmail,
    touched: touched.contactEmail,
    manual: manual.contactEmail,
  });
  const paymentMethodField = resolveSuggestedValue({
    saved: savedApplies ? asPaymentMethod(editSnap?.paymentMethod) : '',
    suggestion: suggestions.paymentMethod
      ? {
          ...suggestions.paymentMethod,
          value: asPaymentMethod(suggestions.paymentMethod.value),
        }
      : undefined,
    touched: touched.paymentMethod,
    manual: manual.paymentMethod,
  });
  const periodicityField = resolveSuggestedValue({
    saved: savedApplies ? asPeriodicity(editSnap?.billingPeriodicity) : '',
    suggestion: suggestions.billingPeriodicity
      ? {
          ...suggestions.billingPeriodicity,
          value: asPeriodicity(suggestions.billingPeriodicity.value),
        }
      : undefined,
    touched: touched.billingPeriodicity,
    manual: manual.billingPeriodicity,
  });

  const clientName = clientField.value;
  const contactName = contactNameField.value;
  const contactEmail = contactEmailField.value;
  const paymentMethod = paymentMethodField.value;
  /** '' = sigue la periodicidad SaaS elegida. */
  const billingPeriodicity = periodicityField.value;

  function setField(key: TouchedKey, value: string) {
    setManual((m) => ({ ...m, [key]: value }));
    setTouched((t) => ({ ...t, [key]: true }));
  }

  function selectPharmacy(nextId: string) {
    if (nextId !== pharmacyId) {
      // Reinicio de cliente/contacto/pago: nada de la farmacia anterior sobrevive.
      setManual({
        clientName: '',
        contactName: '',
        contactEmail: '',
        paymentMethod: '',
        billingPeriodicity: '',
      });
      setTouched(NO_TOUCHED);
    }
    setPharmacyId(nextId);
    setPharmacyQuery('');
    setPickerOpen(false);
  }

  const filteredPharmacies = React.useMemo(
    () => filterQuotePharmacies(pharmacies, pharmacyQuery),
    [pharmacies, pharmacyQuery]
  );

  React.useEffect(() => {
    if (isPilot) {
      setKioskCount(0);
      setOnsiteIncluded(false);
      setOffer('normal');
    }
  }, [isPilot]);

  /** Simular/guardar no reserva plaza: cohortPricing solo fija el año 1 mostrado. */
  const quote = React.useMemo(() => {
    const raw = calculateQuote(config, {
      planId,
      interval,
      kioskCount: isPilot ? 0 : kioskCount,
      onsiteInstallIncluded: isPilot ? false : onsiteIncluded,
      cohortPricing: isPilot
        ? 'normal'
        : offer === 'launch_2027'
          ? 'launch_2027'
          : 'normal',
      includeAppSignupFee: true,
      pilotIncludesKiosk: isPilot && pilotIncludesKiosk,
    });
    if (isPilot || priorPilot === 'none') return raw;
    const adjusted = contractQuoteAfterPilot({
      priorPilot,
      contractsKiosk: raw.kioskCount > 0,
      appSignupFeeCents: raw.appSignupFeeCents,
      hardwareCents: raw.hardwareCents,
    });
    const oneTimeNetCents =
      adjusted.appSignupFeeCents + adjusted.hardwareCents;
    const oneTimeVatCents = applyBps(oneTimeNetCents, config.vatBps);
    const firstYearNetCents =
      oneTimeNetCents + raw.firstYearSubscriptionCents;
    const firstYearVatCents = applyBps(firstYearNetCents, config.vatBps);
    return {
      ...raw,
      appSignupFeeCents: adjusted.appSignupFeeCents,
      hardwareCents: adjusted.hardwareCents,
      oneTimeNetCents,
      oneTimeVatCents,
      oneTimeGrossCents: oneTimeNetCents + oneTimeVatCents,
      firstYearNetCents,
      firstYearVatCents,
      firstYearGrossCents: firstYearNetCents + firstYearVatCents,
    };
  }, [
    config,
    planId,
    interval,
    offer,
    kioskCount,
    isPilot,
    onsiteIncluded,
    pilotIncludesKiosk,
    priorPilot,
  ]);

  const projection = React.useMemo(
    () =>
      buildCommercialYearProjection(config, {
        planId,
        offer: isPilot ? 'normal' : offer,
        interval,
        kioskCount: isPilot ? 0 : kioskCount,
        onsiteInstallIncluded: isPilot ? false : onsiteIncluded,
        includeAppSignupFee: true,
        pilotIncludesKiosk: isPilot && pilotIncludesKiosk,
        serviceStartDate: serviceStart || null,
      }),
    [
      config,
      planId,
      offer,
      interval,
      kioskCount,
      isPilot,
      onsiteIncluded,
      serviceStart,
      pilotIncludesKiosk,
    ]
  );

  const periodLabel = interval === 'monthly' ? 'mes' : 'año';

  const updateDraftAction = getOptionalQuoteAction(
    'updateCommercialQuoteDraftAction'
  );
  const revisionAction = getOptionalQuoteAction(
    'createCommercialQuoteRevisionAction'
  );
  // Borrador: solo se actualiza vía acción dedicada (nunca crear otro por error).
  const draftUpdateUnavailable = isEditingDraft && !updateDraftAction;

  const saveLabel = isEditingDraft
    ? 'Actualizar borrador'
    : isRevisionOfSent
      ? revisionAction
        ? 'Crear revisión'
        : 'Guardar como nuevo presupuesto'
      : 'Guardar presupuesto';

  function buildRecipientFiscal(): QuoteSnapshotPartyFiscal | null {
    if (selectedPharmacy) {
      return {
        legalName: selectedPharmacy.legalName || selectedPharmacy.name || null,
        taxId: selectedPharmacy.taxId || selectedPharmacy.cif || null,
        addressLine: selectedPharmacy.fiscalAddressLine,
        postalCode: selectedPharmacy.fiscalPostalCode,
        city: selectedPharmacy.fiscalCity,
        province: selectedPharmacy.fiscalProvince,
        country: selectedPharmacy.fiscalCountry,
      };
    }
    return savedApplies ? editSnap?.recipientFiscal ?? null : null;
  }

  async function onSave() {
    if (!canSaveQuotes || lock.current) return;
    if (draftUpdateUnavailable) {
      toast.error('Edición de borrador no disponible todavía.', {
        description:
          'Falta la acción del servidor updateCommercialQuoteDraftAction. No se ha guardado nada.',
      });
      return;
    }
    lock.current = true;
    setSaving(true);
    try {
      // Emisor: lo resuelve el servidor desde el perfil vigente del emisor.
      const payload = {
        pharmacyId: pharmacyId === 'none' ? null : pharmacyId,
        pharmacyName: selectedPharmacy?.name ?? null,
        clientName: clientName.trim() || selectedPharmacy?.name || '',
        contactName,
        contactEmail,
        planId,
        interval,
        cohortPricing: offer === 'launch_2027' ? 'launch_2027' : 'normal',
        kioskCount,
        onsiteInstallIncluded: onsiteIncluded,
        pilotIncludesKiosk: isPilot && pilotIncludesKiosk,
        priorPilot: isPilot ? 'none' : priorPilot,
        notes,
        validUntil,
        paymentMethod: (paymentMethod || '') as CommercialQuotePaymentMethod | '',
        billingPeriodicity: (billingPeriodicity || interval) as BillingInterval,
        recipientFiscal: buildRecipientFiscal(),
      };

      let result: Awaited<ReturnType<typeof saveCommercialQuoteAction>>;
      if (isEditingDraft && editQuote && updateDraftAction) {
        result = (await updateDraftAction({
          quoteId: editQuote.id,
          ...payload,
        })) as typeof result;
      } else if (isRevisionOfSent && editQuote && revisionAction) {
        result = (await revisionAction({
          quoteId: editQuote.id,
          ...payload,
        })) as typeof result;
      } else {
        result = await saveCommercialQuoteAction(
          payload as Parameters<typeof saveCommercialQuoteAction>[0]
        );
      }

      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        isEditingDraft
          ? `Borrador ${result.referenceCode ?? ''} actualizado.`.replace('  ', ' ')
          : `Presupuesto ${result.referenceCode} guardado.`,
        {
          description: isEditingDraft
            ? 'Cambios guardados en el borrador.'
            : 'Revísalo en la pestaña Presupuestos.',
        }
      );
      if (isEditingDraft && editQuote) {
        router.push(`/presupuestos/${editQuote.id}`);
        router.refresh();
        return;
      }
      onQuoteSaved?.(result.quoteId);
      router.refresh();
    } finally {
      setSaving(false);
      lock.current = false;
    }
  }

  const periodicitySelectValue = billingPeriodicity || 'follow';

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <Card className="space-y-5 p-5 shadow-soft">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {isEditingDraft
              ? `Editar borrador ${editQuote?.referenceCode ?? ''}`.trim()
              : isRevisionOfSent
                ? `Revisión de ${editQuote?.referenceCode ?? 'presupuesto'}`
                : 'Datos de la oferta'}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {isRevisionOfSent
              ? 'El presupuesto original no se modifica. Los cambios generan uno nuevo.'
              : 'Calcula en vivo y, si procede, guarda una propuesta asociada a farmacia y contacto.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sim-pharmacy-search">Farmacia (opcional)</Label>
          {selectedPharmacy && !pickerOpen ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  {selectedPharmacy.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[
                    selectedPharmacy.taxId || selectedPharmacy.cif,
                    selectedPharmacy.city,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPickerOpen(true)}
              >
                Cambiar
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="sim-pharmacy-search"
                  name="sim-pharmacy-search"
                  autoComplete="off"
                  className="pl-8"
                  value={pharmacyQuery}
                  onChange={(e) => setPharmacyQuery(e.target.value)}
                  placeholder="Buscar por nombre, titular, NIF o localidad"
                />
              </div>
              <ul
                role="listbox"
                aria-label="Farmacias"
                className="max-h-56 divide-y divide-border/60 overflow-y-auto rounded-md border border-border bg-card"
              >
                <li>
                  <button
                    type="button"
                    role="option"
                    aria-selected={pharmacyId === 'none'}
                    className={cn(
                      'w-full px-3 py-2 text-left text-sm hover:bg-muted/50',
                      pharmacyId === 'none' && 'bg-muted/40 font-medium'
                    )}
                    onClick={() => selectPharmacy('none')}
                  >
                    Cliente potencial (sin farmacia)
                  </button>
                </li>
                {filteredPharmacies.slice(0, MAX_PHARMACY_RESULTS).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={pharmacyId === p.id}
                      className={cn(
                        'w-full px-3 py-2 text-left text-sm hover:bg-muted/50',
                        pharmacyId === p.id && 'bg-muted/40 font-medium'
                      )}
                      onClick={() => selectPharmacy(p.id)}
                    >
                      <span className="block text-foreground">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[p.titularName, p.taxId || p.cif, p.city]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </span>
                    </button>
                  </li>
                ))}
                {filteredPharmacies.length === 0 ? (
                  <li className="px-3 py-2 text-xs text-muted-foreground">
                    Ninguna farmacia coincide con «{pharmacyQuery}».
                  </li>
                ) : null}
              </ul>
              {filteredPharmacies.length > MAX_PHARMACY_RESULTS ? (
                <p className="text-[11px] text-muted-foreground">
                  Mostrando {MAX_PHARMACY_RESULTS} de{' '}
                  {filteredPharmacies.length}. Afina la búsqueda para ver más.
                </p>
              ) : null}
            </div>
          )}
          {!selectedPharmacy && !pickerOpen ? (
            <p className="text-xs text-muted-foreground">
              Cliente potencial (sin farmacia).{' '}
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => setPickerOpen(true)}
              >
                Elegir farmacia
              </button>
            </p>
          ) : null}
        </div>

        <SuggestedField
          id="sim-client-name"
          name="sim-client-name"
          label="Nombre comercial"
          value={clientName}
          onChange={(v) => setField('clientName', v)}
          placeholder="Farmacia o cliente potencial"
          suggested={clientField.suggested}
          sourceLabel={clientField.sourceLabel}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <SuggestedField
            id="sim-contact-name"
            name="sim-contact-name"
            label="Persona de contacto (titular)"
            value={contactName}
            onChange={(v) => setField('contactName', v)}
            placeholder="Nombre y apellidos"
            suggested={contactNameField.suggested}
            sourceLabel={contactNameField.sourceLabel}
          />
          <SuggestedField
            id="sim-contact-email"
            name="sim-contact-email"
            label="Email de contacto"
            type="email"
            value={contactEmail}
            onChange={(v) => setField('contactEmail', v)}
            placeholder="contacto@farmacia.es"
            suggested={contactEmailField.suggested}
            sourceLabel={contactEmailField.sourceLabel}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Plan</Label>
            <Select
              value={planId}
              onValueChange={(v) => setPlanId(v as CommercialPlanId)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {config.plans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Intervalo SaaS</Label>
            <Select
              value={interval}
              onValueChange={(v) => setInterval(v as BillingInterval)}
              disabled={isPilot}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Mensual</SelectItem>
                <SelectItem value="annual">
                  Anual SaaS (−{formatBpsPercent(config.saasAnnualDiscountBps)})
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <Label>Forma de pago</Label>
              {paymentMethodField.suggested && paymentMethodField.sourceLabel ? (
                <span className="text-[10px] font-medium uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  {paymentMethodField.sourceLabel} · editable
                </span>
              ) : null}
            </div>
            <Select
              value={paymentMethod || 'unset'}
              onValueChange={(v) => setField('paymentMethod', v === 'unset' ? '' : v)}
              disabled={isPilot}
            >
              <SelectTrigger
                className={cn(paymentMethodField.suggested && SUGGESTED_CLASS)}
                aria-label="Forma de pago"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unset">Sin indicar</SelectItem>
                {PAYMENT_METHOD_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Independiente del intervalo SaaS. No genera cobros ni mandatos.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <Label>Periodicidad de facturación</Label>
              {periodicityField.suggested && periodicityField.sourceLabel ? (
                <span className="text-[10px] font-medium uppercase tracking-wide text-teal-700 dark:text-teal-300">
                  {periodicityField.sourceLabel} · editable
                </span>
              ) : null}
            </div>
            <Select
              value={periodicitySelectValue}
              onValueChange={(v) =>
                setField('billingPeriodicity', v === 'follow' ? '' : v)
              }
              disabled={isPilot}
            >
              <SelectTrigger
                className={cn(periodicityField.suggested && SUGGESTED_CLASS)}
                aria-label="Periodicidad de facturación"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="follow">
                  Igual que el intervalo SaaS (
                  {interval === 'monthly' ? 'mensual' : 'anual'})
                </SelectItem>
                <SelectItem value="monthly">Mensual</SelectItem>
                <SelectItem value="annual">Anual</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Oferta comercial</Label>
          <Select
            value={offer}
            onValueChange={(v) => setOffer(v as SelectableCommercialOffer)}
            disabled={isPilot}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Tarifa normal</SelectItem>
              <SelectItem value="launch_2027">
                Lanzamiento 2027 — primeras{' '}
                {config.assumptions.launchSlots2027} farmacias
              </SelectItem>
            </SelectContent>
          </Select>
          <p className="text-[11px] text-muted-foreground">
            Lanzamiento aplica automáticamente −60 % SaaS en 2027, −30 % en
            2028 y tarifa normal desde 2029 (años naturales). Simular o guardar{' '}
            <strong>no reserva</strong> plaza. {KIOSK_USAGE_FEE_LABEL_ES} no
            recibe descuento SaaS ni prepago anual.
          </p>
        </div>

        {isPilot && (
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
            <p>
              Piloto de 15 días sin cuotas mensuales. La implantación es de{' '}
              {formatCentsEur(pilotOpening('app').implantationCents)}. Si
              incluye kiosko, la fianza de{' '}
              {formatCentsEur(pilotOpening('app_kiosk').depositCents)} no es
              ingreso: personalización digital, sin personalización física
              definitiva.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={pilotIncludesKiosk}
                onChange={(e) => setPilotIncludesKiosk(e.target.checked)}
              />
              Incluir kiosko en la prueba (fianza, sin cuota ni 1.090 €)
            </label>
            <ul className="space-y-1 text-xs">
              {(
                [
                  ['contract_app', 'Contrata solo aplicación'],
                  ['contract_app_kiosk', 'Contrata aplicación y kiosko'],
                  ['no_contract', 'No contrata'],
                ] as const
              ).map(([outcome, label]) => {
                const settled = settlePilot({
                  scope: pilotIncludesKiosk ? 'app_kiosk' : 'app',
                  outcome,
                  kioskRecoveredInGoodCondition:
                    outcome === 'no_contract' ? true : null,
                });
                return (
                  <li key={outcome}>
                    {label}: se compensan{' '}
                    {formatCentsEur(settled.implantationCompensatedCents)}
                    {settled.implantationKeptCents > 0
                      ? ` y se conservan ${formatCentsEur(settled.implantationKeptCents)}`
                      : ''}
                    {settled.depositAppliedCents > 0
                      ? `; fianza aplicada ${formatCentsEur(settled.depositAppliedCents)}; pendiente de personalización ${formatCentsEur(settled.customizationPendingCents)}`
                      : ''}
                    {settled.depositRefundCents > 0
                      ? `; fianza a devolver ${formatCentsEur(settled.depositRefundCents)}`
                      : ''}
                    .
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {!isPilot && (
          <div className="space-y-1.5">
            <Label>Si este presupuesto cierra un piloto</Label>
            <Select
              value={priorPilot}
              onValueChange={(v) => setPriorPilot(v as 'none' | PilotScope)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No procede de un piloto</SelectItem>
                <SelectItem value="app">
                  Piloto solo aplicación (compensar 190 €)
                </SelectItem>
                <SelectItem value="app_kiosk">
                  Piloto con kiosko (compensar 190 € y aplicar la fianza)
                </SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Evita cobrar otra vez la implantación. La fianza no se resta de
              la cuota ni se trata como ingreso. No registra el pago ni emite
              factura.
            </p>
          </div>
        )}

        {config.assumptions.equivalenceSurchargeBps > 0 ? (
          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Recargo de equivalencia / subida de venta activo:{' '}
            {formatBpsPercent(config.assumptions.equivalenceSurchargeBps)} sobre
            precios de venta SaaS, alta y personalización. No aplica al alquiler
            ni a costes.
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sim-kiosks">N.º de kioskos</Label>
            <Input
              id="sim-kiosks"
              type="number"
              min={0}
              step={1}
              disabled={isPilot}
              value={isPilot ? 0 : kioskCount}
              onChange={(e) =>
                setKioskCount(
                  Math.max(0, Math.floor(Number(e.target.value) || 0))
                )
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Personalización kiosko (unitario)</Label>
            <Input
              disabled
              value={formatCentsEur(config.kioskHardwareUnitCents)}
              readOnly
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="sim-onsite">Instalación presencial</Label>
            <Select
              value={onsiteIncluded ? 'included' : 'excluded'}
              onValueChange={(v) => setOnsiteIncluded(v === 'included')}
              disabled={isPilot}
            >
              <SelectTrigger id="sim-onsite">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="excluded">No incluida</SelectItem>
                <SelectItem value="included">Incluida</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Extra contractual sin importe: no modifica precios, IVA ni cuotas.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-start">Inicio de servicio previsto</Label>
            <Input
              id="sim-start"
              type="date"
              value={serviceStart}
              onChange={(e) => setServiceStart(e.target.value)}
              disabled={isPilot}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sim-valid">Vigencia de la oferta</Label>
            <Input
              id="sim-valid"
              type="date"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              disabled={isPilot}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sim-notes">Notas del presupuesto</Label>
          <Textarea
            id="sim-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observaciones comerciales (se guardan con la propuesta)"
            rows={3}
          />
        </div>

        <Button
          type="button"
          className="w-full gap-1.5 sm:w-auto"
          disabled={
            !canSaveQuotes || saving || draftUpdateUnavailable
          }
          onClick={() => void onSave()}
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saveLabel}
        </Button>
        {draftUpdateUnavailable ? (
          <p className="text-[11px] text-amber-800 dark:text-amber-200">
            La actualización de borradores aún no está disponible en el
            servidor (updateCommercialQuoteDraftAction). No se guardará nada
            hasta entonces.
          </p>
        ) : null}
        {!canSaveQuotes ? (
          <p className="text-[11px] text-muted-foreground">
            Necesitas permiso platform.commercial_quotes.manage para guardar.
          </p>
        ) : null}
      </Card>

      <div className="space-y-4">
        <Card className="p-5 shadow-soft">
          <h3 className="text-sm font-semibold text-foreground">Pago único</h3>
          <dl className="mt-3 space-y-2 text-sm">
            <Row
              label="Alta de la aplicación (pago único)"
              value={formatCentsEur(quote.appSignupFeeCents)}
            />
            <Row
              label="Personalización kiosko"
              value={formatCentsEur(quote.hardwareCents)}
            />
            <Row
              label="Fianza del kiosko (no es ingreso)"
              value={formatCentsEur(quote.kioskDepositCents)}
            />
            <Row
              label="Instalación presencial"
              value={quote.onsiteInstallIncluded ? 'Incluida' : 'No incluida'}
            />
            <Row
              label="Neto sin IVA"
              value={formatCentsEur(quote.oneTimeNetCents)}
              strong
            />
            <Row label="IVA" value={formatCentsEur(quote.oneTimeVatCents)} />
            <Row
              label="Total con IVA"
              value={formatCentsEur(quote.oneTimeGrossCents)}
              strong
            />
          </dl>
        </Card>

        <Card className="p-5 shadow-soft">
          <h3 className="text-sm font-semibold text-foreground">
            Suscripción ({periodLabel})
          </h3>
          <dl className="mt-3 space-y-2 text-sm">
            <Row
              label={`Plan ${plan.name} (SaaS)`}
              value={formatCentsEur(quote.planRecurringCents)}
            />
            <Row
              label={`${KIOSK_USAGE_FEE_LABEL_ES} (${quote.kioskCount})`}
              value={formatCentsEur(quote.kioskLicenseRecurringCents)}
            />
            <Row
              label="Cuota neta sin IVA"
              value={formatCentsEur(quote.recurringNetCents)}
              strong
            />
            <Row
              label="IVA cuota"
              value={formatCentsEur(quote.recurringVatCents)}
            />
            <Row
              label="Cuota con IVA"
              value={formatCentsEur(quote.recurringGrossCents)}
              strong
            />
          </dl>
        </Card>

        <Card className="border-primary/20 bg-primary/5 p-5 shadow-soft">
          <h3 className="text-sm font-semibold text-foreground">
            Resumen primer año
          </h3>
          {clientName.trim() ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {clientName.trim()}
              {contactName.trim() ? ` · ${contactName.trim()}` : ''}
            </p>
          ) : null}
          <dl className="mt-3 space-y-2 text-sm">
            <Row
              label="Pago inicial sin IVA"
              value={formatCentsEur(quote.oneTimeNetCents)}
            />
            <Row
              label="Suscripciones año 1 sin IVA"
              value={formatCentsEur(quote.firstYearSubscriptionCents)}
            />
            <Row
              label="Total año 1 sin IVA"
              value={formatCentsEur(quote.firstYearNetCents)}
              strong
            />
            <Row
              label="IVA año 1"
              value={formatCentsEur(quote.firstYearVatCents)}
            />
            <Row
              label="Total año 1 con IVA"
              value={formatCentsEur(quote.firstYearGrossCents)}
              strong
              highlight
            />
          </dl>
          <p className="mt-3 text-[11px] text-muted-foreground">
            El alta forma parte del pago inicial (año 2027) y no se repite. Los
            importes de «años posteriores» se detallan en la proyección 2027–
            2029. Vigencia: {validUntil || '—'}.
          </p>
        </Card>

        {!isPilot ? (
          <Card className="p-5 shadow-soft">
            <h3 className="text-sm font-semibold text-foreground">
              Proyección económica 2027–2029
            </h3>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Años naturales · 12 meses completos por ejercicio (referencia).
              Coste anualizado ≠ calendario real de cobros mensuales.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-1.5 pr-2 font-medium">Concepto</th>
                    {projection.rows.map((r) => (
                      <th key={String(r.calendarYear)} className="py-1.5 px-1 font-medium">
                        {r.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-foreground">
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2">Dto. SaaS</td>
                    {projection.rows.map((r) => (
                      <td key={`d-${String(r.calendarYear)}`} className="py-1.5 px-1">
                        {r.saasDiscountBps
                          ? `−${formatBpsPercent(r.saasDiscountBps)}`
                          : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2">Cuota mens. SaaS</td>
                    {projection.rows.map((r) => (
                      <td key={`s-${String(r.calendarYear)}`} className="py-1.5 px-1">
                        {formatCentsEur(r.saasMonthlyCents)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2">Cuota mens. kioskos</td>
                    {projection.rows.map((r) => (
                      <td key={`k-${String(r.calendarYear)}`} className="py-1.5 px-1">
                        {formatCentsEur(r.kioskMonthlyCents)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2">Recurrente anual</td>
                    {projection.rows.map((r) => (
                      <td key={`a-${String(r.calendarYear)}`} className="py-1.5 px-1">
                        {formatCentsEur(r.recurringAnnualCents)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2">Pagos iniciales</td>
                    {projection.rows.map((r) => (
                      <td key={`o-${String(r.calendarYear)}`} className="py-1.5 px-1">
                        {formatCentsEur(r.oneTimeNetCents)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2 font-medium">Total sin IVA</td>
                    {projection.rows.map((r) => (
                      <td
                        key={`n-${String(r.calendarYear)}`}
                        className="py-1.5 px-1 font-medium"
                      >
                        {formatCentsEur(r.yearNetCents)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-1.5 pr-2">IVA ({formatBpsPercent(config.vatBps)})</td>
                    {projection.rows.map((r) => (
                      <td key={`v-${String(r.calendarYear)}`} className="py-1.5 px-1">
                        {formatCentsEur(r.yearVatCents)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-2 font-semibold">Total con IVA</td>
                    {projection.rows.map((r) => (
                      <td
                        key={`g-${String(r.calendarYear)}`}
                        className="py-1.5 px-1 font-semibold text-primary"
                      >
                        {formatCentsEur(r.yearGrossCents)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            {offer === 'launch_2027' ? (
              <p className="mt-2 text-[11px] text-muted-foreground">
                Ahorro SaaS acumulado 3 años vs tarifa normal:{' '}
                {formatCentsEur(projection.cumulativeSaasSavingsCents)}.
              </p>
            ) : null}
            <p className="mt-2 text-[11px] text-muted-foreground">
              {TARIFF_REVISION_NOTE_ES}
            </p>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  strong,
  highlight,
}: {
  label: string;
  value: string;
  strong?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'tabular-nums text-foreground',
          strong && 'font-semibold',
          highlight && 'text-base text-primary'
        )}
      >
        {value}
      </dd>
    </div>
  );
}
