'use client';

import * as React from 'react';
import {
  FlaskConical,
  CalendarPlus,
  Play,
  Ban,
  Loader2,
  ClipboardCheck,
  Plus,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import type {
  CommercialPilotRow,
  PilotKpis,
  PilotTrialPlanSku,
  ReadinessCheck,
} from '@/lib/commercial/pilots-queries';
import { isPaidSkuAvailable } from '@/lib/commercial/available-skus';
import { commercialPlanLabel } from '@/lib/commercial/commercial-plan-labels';
import {
  activateCommercialTrialAction,
  endCommercialTrialAction,
  extendCommercialTrialAction,
  getTrialReadinessAction,
} from '@/app/(app)/tarifas/actions';
import type {
  CommercialQuoteListItem,
  QuotePharmacyOption,
} from '@/lib/commercial/quote-types';
import { CommercialPrepDialog } from '@/components/tarifas/commercial-prep-dialog';
import { PilotReadinessDialog } from '@/components/tarifas/pilot-readiness-dialog';
import {
  catalogModeLabelEs,
  pharmacyStatusLabelEs,
} from '@/lib/commercial/readiness-presentation';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

const COLUMNS = [
  'Farmacia',
  'Plan en prueba',
  'Estado piloto',
  'Catálogo',
  'Activación',
  'Vencimiento',
  'Días',
  'Ampliación',
  'Acciones',
] as const;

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

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function statusBadge(status: CommercialPilotRow['trialStatus']) {
  const map: Record<
    CommercialPilotRow['trialStatus'],
    { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }
  > = {
    draft: { label: 'Borrador', variant: 'outline' },
    ready: { label: 'Preparado', variant: 'secondary' },
    active: { label: 'Activo', variant: 'default' },
    extended: { label: 'Ampliado', variant: 'default' },
    ended: { label: 'Finalizado', variant: 'outline' },
    converted: { label: 'Convertido en cliente', variant: 'default' },
    cancelled: { label: 'Cancelado', variant: 'destructive' },
  };
  const cfg = map[status] ?? { label: status, variant: 'outline' as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PilotsPanel({
  initialRows,
  initialKpis,
  loadError,
  canManage,
  availableSkuKeys = null,
  pharmacies = [],
  quotes = [],
  initialPharmacyId = null,
  autoOpenPrep = false,
}: {
  initialRows: CommercialPilotRow[];
  initialKpis: PilotKpis;
  loadError?: string | null;
  canManage: boolean;
  /** SKUs activos con plan técnico (null = sin filtrar; el servidor valida igualmente). */
  availableSkuKeys?: string[] | null;
  pharmacies?: QuotePharmacyOption[];
  quotes?: CommercialQuoteListItem[];
  initialPharmacyId?: string | null;
  /** Abrir el diálogo de preparación al montar (p. ej. desde ficha). */
  autoOpenPrep?: boolean;
}) {
  const router = useRouter();
  /** Evita doble envío / clics repetidos en mutaciones comerciales. */
  const mutationLock = React.useRef(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const trialPlanOptions = React.useMemo(
    () =>
      TRIAL_PLAN_OPTIONS.filter((o) =>
        isPaidSkuAvailable(availableSkuKeys, o.value)
      ),
    [availableSkuKeys]
  );
  const defaultTrialPlan: PilotTrialPlanSku =
    trialPlanOptions[0]?.value ?? 'general';
  const openTrialsByPharmacyId = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const row of initialRows) {
      map.set(row.pharmacyId, row.trialStatus);
    }
    return map;
  }, [initialRows]);

  React.useEffect(() => {
    if (autoOpenPrep && canManage) {
      setCreateOpen(true);
    }
  }, [autoOpenPrep, canManage]);

  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [activateTarget, setActivateTarget] =
    React.useState<CommercialPilotRow | null>(null);
  const [activatePlan, setActivatePlan] =
    React.useState<PilotTrialPlanSku>(defaultTrialPlan);
  const [endTarget, setEndTarget] = React.useState<CommercialPilotRow | null>(
    null
  );
  const [extendTarget, setExtendTarget] =
    React.useState<CommercialPilotRow | null>(null);
  const [extendReason, setExtendReason] = React.useState('');
  const [endReason, setEndReason] = React.useState('');

  const [readinessOpen, setReadinessOpen] = React.useState(false);
  const [readinessLoading, setReadinessLoading] = React.useState(false);
  const [readinessPharmacyId, setReadinessPharmacyId] = React.useState<
    string | null
  >(null);
  const [readinessPharmacy, setReadinessPharmacy] = React.useState<string | null>(
    null
  );
  const [readinessReady, setReadinessReady] = React.useState<boolean | null>(
    null
  );
  const [readinessChecks, setReadinessChecks] = React.useState<
    ReadinessCheck[]
  >([]);
  const [readinessPlanSku, setReadinessPlanSku] = React.useState<string | null>(
    null
  );
  const [readinessCatalogMode, setReadinessCatalogMode] = React.useState<
    string | null
  >(null);

  async function loadReadiness(pharmacyId: string, pharmacyName: string) {
    if (readinessLoading) return;
    setReadinessPharmacyId(pharmacyId);
    setReadinessPharmacy(pharmacyName);
    setReadinessOpen(true);
    setReadinessLoading(true);
    setReadinessReady(null);
    setReadinessChecks([]);
    const result = await getTrialReadinessAction(pharmacyId);
    setReadinessLoading(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setReadinessReady(result.ready);
    setReadinessChecks(result.checks);
    setReadinessPlanSku(result.trialPlanSku);
    setReadinessCatalogMode(result.catalogMode);
  }

  async function openReadiness(row: CommercialPilotRow) {
    setReadinessPlanSku(row.trialPlanSku);
    setReadinessCatalogMode(row.catalogMode);
    await loadReadiness(row.pharmacyId, row.pharmacyName);
  }

  async function confirmActivate() {
    if (!activateTarget || mutationLock.current) return;
    mutationLock.current = true;
    const pharmacyId = activateTarget.pharmacyId;
    const planSku = activatePlan;
    setBusyId(pharmacyId);
    setActivateTarget(null);
    try {
      const result = await activateCommercialTrialAction(pharmacyId, planSku);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.trialStatus === 'active' || result.trialStatus === 'extended'
          ? 'Piloto activado (15 días).'
          : `Piloto: ${result.trialStatus}`
      );
      router.refresh();
    } finally {
      setBusyId(null);
      mutationLock.current = false;
    }
  }

  async function confirmExtend() {
    if (!extendTarget || mutationLock.current) return;
    mutationLock.current = true;
    const pharmacyId = extendTarget.pharmacyId;
    const reason = extendReason;
    setBusyId(pharmacyId);
    try {
      const result = await extendCommercialTrialAction(pharmacyId, reason);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Piloto ampliado +15 días.');
      setExtendTarget(null);
      setExtendReason('');
      router.refresh();
    } finally {
      setBusyId(null);
      mutationLock.current = false;
    }
  }

  async function confirmEnd() {
    if (!endTarget || mutationLock.current) return;
    mutationLock.current = true;
    const pharmacyId = endTarget.pharmacyId;
    const reason = endReason;
    setBusyId(pharmacyId);
    setEndTarget(null);
    setEndReason('');
    try {
      const result = await endCommercialTrialAction(pharmacyId, reason);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Piloto finalizado (sin conversión automática).');
      router.refresh();
    } finally {
      setBusyId(null);
      mutationLock.current = false;
    }
  }

  const kpis = [
    { label: 'Activos', value: initialKpis.active },
    { label: 'Vencen en 3 días', value: initialKpis.expiringSoon },
    { label: 'Finalizados', value: initialKpis.ended },
    { label: 'Ampliados', value: initialKpis.extended },
  ];

  return (
    <div className="space-y-6">
      <Card className="border-dashed border-primary/30 bg-primary/5 p-4">
        <div className="flex flex-wrap items-start gap-3">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">
              Pilotos comerciales (15 días + ampliación única)
            </p>
            <p>
              Puedes preparar una farmacia{' '}
              <span className="font-medium text-foreground">existente</span>{' '}
              (p. ej. Registrada) o crear una nueva. El piloto queda en{' '}
              <span className="font-medium text-foreground">Preparado</span>; el
              reloj solo arranca con «Activar». Separado de reserva promocional,
              contratación y facturación.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label} className="p-4 shadow-soft">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {kpi.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
              {kpi.value}
            </p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Listado de pilotos
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Datos en vivo desde pharmacy_commercial_trials.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={!canManage}
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" />
            Preparar farmacia comercial
          </Button>
        </div>

        {loadError ? (
          <p className="px-5 py-8 text-center text-sm text-destructive">
            {loadError}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {COLUMNS.map((col) => (
                    <th
                      key={col}
                      className="px-4 py-3 font-medium text-muted-foreground"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {initialRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={COLUMNS.length}
                      className="px-4 py-14 text-center text-sm text-muted-foreground"
                    >
                      No hay pilotos comerciales todavía.
                    </td>
                  </tr>
                ) : (
                  initialRows.map((row) => {
                    const busy = busyId === row.pharmacyId;
                    const canActivate = row.trialStatus === 'ready';
                    const canExtend =
                      (row.trialStatus === 'active' ||
                        row.trialStatus === 'extended' ||
                        row.trialStatus === 'ended') &&
                      !row.extensionUsed;
                    const canEnd =
                      row.trialStatus === 'active' ||
                      row.trialStatus === 'extended';
                    return (
                      <tr
                        key={row.trialId}
                        className="border-b border-border/70 last:border-0"
                      >
                        <td className="px-4 py-3">
                          <div className="min-w-0 space-y-0.5">
                            <Link
                              href={`/farmacias/${row.pharmacyId}`}
                              className="font-medium text-foreground underline-offset-2 hover:underline"
                            >
                              {row.pharmacyName}
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              Farmacia:{' '}
                              {pharmacyStatusLabelEs(row.pharmacyStatus)}
                              {row.publicUrl ? (
                                <>
                                  {' · '}
                                  <a
                                    href={row.publicUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline"
                                  >
                                    QR <ExternalLink className="h-3 w-3" />
                                  </a>
                                </>
                              ) : null}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm">
                          {row.trialPlanSku
                            ? commercialPlanLabel(row.trialPlanSku)
                            : '—'}
                        </td>
                        <td className="px-4 py-3">{statusBadge(row.trialStatus)}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {catalogModeLabelEs(row.catalogMode)}
                          {row.catalogMode === 'generic'
                            ? ` · ${row.genericProductCount} genéricos`
                            : null}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {formatDate(row.activatedAt)}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {formatDate(row.endsAt)}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {row.daysRemaining == null ? (
                            '—'
                          ) : (
                            <span
                              className={cn(
                                row.daysRemaining <= 3 &&
                                  row.daysRemaining >= 0 &&
                                  'font-medium text-amber-600'
                              )}
                            >
                              {row.daysRemaining}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {row.extensionUsed ? 'Usada' : 'Disponible'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 px-2"
                              disabled={!canManage || busy}
                              onClick={() => void openReadiness(row)}
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              Comprobar preparación
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 gap-1 px-2"
                              disabled={!canManage || !canActivate || busy}
                              onClick={() => {
                                setActivatePlan(
                                  row.trialPlanSku &&
                                    trialPlanOptions.some(
                                      (o) => o.value === row.trialPlanSku
                                    )
                                    ? row.trialPlanSku
                                    : defaultTrialPlan
                                );
                                setActivateTarget(row);
                              }}
                            >
                              {busy && canActivate ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                              Activar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 px-2"
                              disabled={!canManage || !canExtend || busy}
                              onClick={() => {
                                setExtendReason('');
                                setExtendTarget(row);
                              }}
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                              Ampliar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1 px-2"
                              disabled={!canManage || !canEnd || busy}
                              onClick={() => {
                                setEndReason('');
                                setEndTarget(row);
                              }}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              Finalizar
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CommercialPrepDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        canManage={canManage}
        pharmacies={pharmacies}
        quotes={quotes}
        openTrialsByPharmacyId={openTrialsByPharmacyId}
        availableSkuKeys={availableSkuKeys}
        initialPharmacyId={initialPharmacyId}
      />

      <PilotReadinessDialog
        open={readinessOpen}
        onOpenChange={setReadinessOpen}
        pharmacyId={readinessPharmacyId}
        pharmacyName={readinessPharmacy}
        loading={readinessLoading}
        ready={readinessReady}
        checks={readinessChecks}
        trialPlanSku={readinessPlanSku}
        catalogMode={readinessCatalogMode}
        onRecheck={() => {
          if (readinessPharmacyId && readinessPharmacy) {
            void loadReadiness(readinessPharmacyId, readinessPharmacy);
          }
        }}
      />

      <AlertDialog
        open={!!activateTarget}
        onOpenChange={(o) => !o && setActivateTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Activar piloto de 15 días?</AlertDialogTitle>
            <AlertDialogDescription>
              Arrancará el reloj comercial de{' '}
              <strong>{activateTarget?.pharmacyName}</strong> sobre el plan
              seleccionado. No reserva plaza ni genera cobros. Solo si la
              preparación está completa.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5 py-2">
            <Label>Plan que se probará</Label>
            <Select
              value={activatePlan}
              onValueChange={(v) => setActivatePlan(v as PilotTrialPlanSku)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {trialPlanOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={trialPlanOptions.length === 0}
              onClick={(e) => {
                e.preventDefault();
                void confirmActivate();
              }}
            >
              Activar piloto
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={!!extendTarget}
        onOpenChange={(o) => !o && setExtendTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ampliar piloto +15 días</DialogTitle>
            <DialogDescription>
              Solo una vez. Motivo obligatorio (mín. 3 caracteres) para{' '}
              {extendTarget?.pharmacyName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="extend-reason">Motivo</Label>
            <Input
              id="extend-reason"
              value={extendReason}
              onChange={(e) => setExtendReason(e.target.value)}
              placeholder="Ej. retraso en onboarding del titular"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setExtendTarget(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={extendReason.trim().length < 3}
              onClick={() => void confirmExtend()}
            >
              Confirmar ampliación
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!endTarget} onOpenChange={(o) => !o && setEndTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Finalizar piloto</DialogTitle>
            <DialogDescription>
              Sin conversión automática a plan de pago. Farmacia:{' '}
              {endTarget?.pharmacyName}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="end-reason">Motivo (opcional)</Label>
            <Input
              id="end-reason"
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEndTarget(null)}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={() => void confirmEnd()}>
              Finalizar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
