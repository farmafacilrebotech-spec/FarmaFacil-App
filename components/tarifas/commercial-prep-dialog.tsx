'use client';

import * as React from 'react';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import {
  createPharmacyCommercialPrepAction,
  prepareExistingPharmacyCommercialPrepAction,
} from '@/app/(app)/tarifas/actions';
import { isPaidSkuAvailable } from '@/lib/commercial/available-skus';
import { commercialPlanLabel } from '@/lib/commercial/commercial-plan-labels';
import {
  filterPharmaciesEligibleForCommercialPrep,
  listVigenteQuotesForPharmacy,
  suggestTrialPlanFromQuote,
  type CommercialPrepMode,
} from '@/lib/commercial/commercial-prep';
import { filterQuotePharmacies } from '@/lib/commercial/quote-suggestions';
import type {
  CommercialQuoteListItem,
  QuotePharmacyOption,
} from '@/lib/commercial/quote-types';
import type { PilotTrialPlanSku } from '@/lib/commercial/pilots-queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const TRIAL_PLAN_OPTIONS: {
  value: PilotTrialPlanSku;
  label: string;
}[] = [
  { value: 'general', label: commercialPlanLabel('general') },
  { value: 'personalized', label: commercialPlanLabel('personalized') },
  {
    value: 'ai_personalized',
    label: commercialPlanLabel('ai_personalized'),
  },
];

const MAX_RESULTS = 40;

export function CommercialPrepDialog({
  open,
  onOpenChange,
  canManage,
  pharmacies,
  quotes,
  openTrialsByPharmacyId,
  availableSkuKeys = null,
  initialPharmacyId = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  pharmacies: QuotePharmacyOption[];
  quotes: CommercialQuoteListItem[];
  openTrialsByPharmacyId: Map<string, string>;
  availableSkuKeys?: string[] | null;
  initialPharmacyId?: string | null;
}) {
  const router = useRouter();
  const lock = React.useRef(false);
  const [creating, setCreating] = React.useState(false);
  const [mode, setMode] = React.useState<CommercialPrepMode>('existing');
  const [pharmacyQuery, setPharmacyQuery] = React.useState('');
  const [pickerOpen, setPickerOpen] = React.useState(true);
  const [pharmacyId, setPharmacyId] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [city, setCity] = React.useState('');
  const [quoteId, setQuoteId] = React.useState<string>('none');

  const trialPlanOptions = React.useMemo(
    () =>
      TRIAL_PLAN_OPTIONS.filter((o) =>
        isPaidSkuAvailable(availableSkuKeys, o.value)
      ),
    [availableSkuKeys]
  );
  const defaultTrialPlan: PilotTrialPlanSku =
    trialPlanOptions[0]?.value ?? 'general';
  const [prepTrialPlan, setPrepTrialPlan] =
    React.useState<PilotTrialPlanSku>(defaultTrialPlan);

  const eligible = React.useMemo(
    () =>
      filterPharmaciesEligibleForCommercialPrep(pharmacies, {
        openTrialsByPharmacyId,
      }),
    [pharmacies, openTrialsByPharmacyId]
  );

  const filtered = React.useMemo(
    () => filterQuotePharmacies(eligible, pharmacyQuery),
    [eligible, pharmacyQuery]
  );

  const selectedPharmacy = React.useMemo(
    () => eligible.find((p) => p.id === pharmacyId) ?? null,
    [eligible, pharmacyId]
  );

  const vigenteQuotes = React.useMemo(
    () =>
      pharmacyId ? listVigenteQuotesForPharmacy(quotes, pharmacyId) : [],
    [quotes, pharmacyId]
  );

  const selectedQuote = React.useMemo(
    () => vigenteQuotes.find((q) => q.id === quoteId) ?? null,
    [vigenteQuotes, quoteId]
  );

  React.useEffect(() => {
    if (!open) return;
    setMode('existing');
    setCreating(false);
    setPharmacyQuery('');
    setQuoteId('none');
    setPrepTrialPlan(defaultTrialPlan);

    const wanted = initialPharmacyId?.trim() || null;
    const found = wanted
      ? eligible.find((p) => p.id === wanted) ?? null
      : null;
    if (found) {
      setPharmacyId(found.id);
      setPickerOpen(false);
      setName(found.name);
      setEmail(found.email ?? found.contactEmail ?? '');
      setPhone(found.phone ?? '');
      setCity(found.city ?? '');
      const firstQuote = listVigenteQuotesForPharmacy(quotes, found.id)[0];
      if (firstQuote) {
        setQuoteId(firstQuote.id);
        const suggested = suggestTrialPlanFromQuote(firstQuote);
        if (
          suggested &&
          trialPlanOptions.some((o) => o.value === suggested)
        ) {
          setPrepTrialPlan(suggested);
        }
      }
    } else {
      setPharmacyId(null);
      setPickerOpen(true);
      setName('');
      setEmail('');
      setPhone('');
      setCity('');
    }
    // Solo al abrir / cambiar farmacia inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPharmacyId]);

  function selectPharmacy(id: string) {
    const p = eligible.find((x) => x.id === id);
    if (!p) return;
    setPharmacyId(p.id);
    setPickerOpen(false);
    setName(p.name);
    setEmail(p.email ?? p.contactEmail ?? '');
    setPhone(p.phone ?? '');
    setCity(p.city ?? '');
    const first = listVigenteQuotesForPharmacy(quotes, p.id)[0];
    if (first) {
      setQuoteId(first.id);
      const suggested = suggestTrialPlanFromQuote(first);
      if (suggested && trialPlanOptions.some((o) => o.value === suggested)) {
        setPrepTrialPlan(suggested);
      }
    } else {
      setQuoteId('none');
    }
  }

  function onQuoteChange(id: string) {
    setQuoteId(id);
    if (id === 'none') return;
    const q = vigenteQuotes.find((x) => x.id === id);
    const suggested = suggestTrialPlanFromQuote(q);
    if (suggested && trialPlanOptions.some((o) => o.value === suggested)) {
      setPrepTrialPlan(suggested);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage || lock.current) return;
    if (mode === 'existing' && !pharmacyId) {
      toast.error('Selecciona una farmacia existente.');
      return;
    }
    if (mode === 'new' && !name.trim()) {
      toast.error('El nombre de la farmacia es obligatorio.');
      return;
    }
    lock.current = true;
    setCreating(true);
    try {
      const result =
        mode === 'existing'
          ? await prepareExistingPharmacyCommercialPrepAction({
              pharmacyId: pharmacyId!,
              trialPlanSku: prepTrialPlan,
              quoteId: quoteId !== 'none' ? quoteId : null,
              quoteReferenceCode: selectedQuote?.referenceCode ?? null,
            })
          : await createPharmacyCommercialPrepAction({
              name,
              email,
              phone,
              city,
              trialPlanSku: prepTrialPlan,
            });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        mode === 'existing'
          ? 'Piloto comercial preparado sobre la farmacia existente (sin activar).'
          : 'Farmacia comercial preparada (piloto sin activar).',
        {
          description: [
            result.trialPlanSku
              ? `Plan en prueba: ${commercialPlanLabel(result.trialPlanSku)}`
              : null,
            selectedQuote?.referenceCode
              ? `Referencia: ${selectedQuote.referenceCode}`
              : null,
            'Sin contador de 15 días, sin plaza ni cobros.',
          ]
            .filter(Boolean)
            .join(' · '),
        }
      );
      onOpenChange(false);
      router.refresh();
    } finally {
      setCreating(false);
      lock.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Preparar farmacia comercial</DialogTitle>
          <DialogDescription>
            Prepara el piloto (estado Preparado) y el plan de prueba. No inicia
            el contador de 15 días, no reserva plaza, no crea suscripción ni
            genera cobros.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void onSubmit(e)} className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              Modalidad
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={creating}
                className={cn(
                  'rounded-md border px-3 py-2 text-left text-sm',
                  mode === 'existing'
                    ? 'border-primary bg-primary/5 font-medium'
                    : 'border-border hover:bg-muted/40'
                )}
                onClick={() => setMode('existing')}
              >
                Farmacia existente
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  Por defecto · sin duplicar ficha
                </span>
              </button>
              <button
                type="button"
                disabled={creating}
                className={cn(
                  'rounded-md border px-3 py-2 text-left text-sm',
                  mode === 'new'
                    ? 'border-primary bg-primary/5 font-medium'
                    : 'border-border hover:bg-muted/40'
                )}
                onClick={() => {
                  setMode('new');
                  setPharmacyId(null);
                  setQuoteId('none');
                  setName('');
                  setEmail('');
                  setPhone('');
                  setCity('');
                }}
              >
                Nueva farmacia
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  Alta comercial desde cero
                </span>
              </button>
            </div>
          </fieldset>

          {mode === 'existing' ? (
            <div className="space-y-1.5">
              <Label htmlFor="prep-pharmacy-search">Farmacia *</Label>
              {selectedPharmacy && !pickerOpen ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      {selectedPharmacy.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        selectedPharmacy.titularName,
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
                    disabled={creating}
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
                      id="prep-pharmacy-search"
                      name="prep-pharmacy-search"
                      autoComplete="off"
                      className="pl-8"
                      value={pharmacyQuery}
                      disabled={creating}
                      onChange={(e) => setPharmacyQuery(e.target.value)}
                      placeholder="Buscar por nombre, titular, NIF o localidad"
                    />
                  </div>
                  <ul
                    role="listbox"
                    aria-label="Farmacias elegibles"
                    className="max-h-48 divide-y divide-border/60 overflow-y-auto rounded-md border border-border bg-card"
                  >
                    {filtered.slice(0, MAX_RESULTS).map((p) => (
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
                              .join(' · ') ||
                              (p.planKey === 'registered'
                                ? 'Registrada'
                                : '—')}
                          </span>
                        </button>
                      </li>
                    ))}
                    {filtered.length === 0 ? (
                      <li className="px-3 py-2 text-xs text-muted-foreground">
                        Ninguna farmacia elegible coincide con la búsqueda.
                      </li>
                    ) : null}
                  </ul>
                </div>
              )}
            </div>
          ) : null}

          {mode === 'existing' && pharmacyId ? (
            <div className="space-y-1.5">
              <Label htmlFor="prep-quote">Presupuesto de referencia</Label>
              <select
                id="prep-quote"
                className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={quoteId}
                disabled={creating}
                onChange={(e) => onQuoteChange(e.target.value)}
              >
                <option value="none">Sin presupuesto (opcional)</option>
                {vigenteQuotes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {(q.referenceCode || q.id.slice(0, 8)) +
                      ` · ${q.status} · ${commercialPlanLabel(q.commercialSkuKey)}`}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                No es obligatorio ni exige aceptación. Sugiere el plan de
                prueba; puedes cambiarlo.
              </p>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="prep-name">Nombre *</Label>
            <Input
              id="prep-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required={mode === 'new'}
              disabled={creating || mode === 'existing'}
              readOnly={mode === 'existing'}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prep-plan">Plan que desea probar *</Label>
            <select
              id="prep-plan"
              className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={prepTrialPlan}
              disabled={creating}
              onChange={(e) =>
                setPrepTrialPlan(e.target.value as PilotTrialPlanSku)
              }
              required
            >
              {trialPlanOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {trialPlanOptions.length === 0 ? (
              <p className="text-xs text-destructive">
                No hay planes comerciales activos disponibles para el piloto.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Editable aunque venga sugerido por un presupuesto. Elegir
                Asistente IA prepara el catálogo personalizado, no inicia los
                15 días y no crea una suscripción de pago.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prep-email">Email</Label>
              <Input
                id="prep-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={creating || mode === 'existing'}
                readOnly={mode === 'existing'}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prep-phone">Teléfono</Label>
              <Input
                id="prep-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={creating || mode === 'existing'}
                readOnly={mode === 'existing'}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prep-city">Ciudad</Label>
            <Input
              id="prep-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={creating || mode === 'existing'}
              readOnly={mode === 'existing'}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={creating}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                creating ||
                trialPlanOptions.length === 0 ||
                (mode === 'existing' ? !pharmacyId : !name.trim())
              }
            >
              {creating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Preparando…
                </>
              ) : (
                'Preparar (sin activar)'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
