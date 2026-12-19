'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Circle, Loader2, Minus } from 'lucide-react';
import { toast } from 'sonner';

import {
  activateCommercialTrialAction,
  endCommercialTrialAction,
} from '@/app/(app)/tarifas/actions';
import {
  recordPharmacyImplantationPaymentAction,
  rectifyImplantationPaymentAction,
  setPharmacyInternalTestAction,
  simulateImplantationRefundAction,
} from '@/app/(app)/farmacias/implantation-actions';
import {
  convertKioskAssignmentAction,
  linkKioskAssetToDeviceAction,
  receiveReturnedKioskAction,
} from '@/app/(app)/inventario-kioskos/actions';
import {
  implantationCharge,
  type ImplantationConcept,
} from '@/lib/commercial/implantation-payments';
import { savePilotGuideConfigAction } from '@/app/(app)/farmacias/pilot-guide-actions';
import type { PilotScope } from '@/lib/commercial/pilot-economics';
import type {
  PilotGuideStep,
  PilotGuideStepId,
  PilotMoneyLine,
} from '@/lib/commercial/pilot-guide';
import type { PilotTrialPlanSku } from '@/lib/commercial/pilots-queries';
import type { PilotPhase, PilotServiceLine } from '@/lib/commercial/pilot-phase';
import { commercialPlanLabel } from '@/lib/commercial/commercial-plan-labels';
import { formatCentsEur } from '@/lib/tarifas';
import { Button } from '@/components/ui/button';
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
import { cn } from '@/lib/utils';

const PLANS: PilotTrialPlanSku[] = [
  'general',
  'personalized',
  'ai_personalized',
];

function StepMark({ state }: { state: PilotGuideStep['state'] }) {
  if (state === 'done') {
    return (
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-600 text-white">
        <Check className="h-4 w-4" />
      </span>
    );
  }
  if (state === 'na') {
    return (
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Minus className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border text-muted-foreground">
      <Circle className="h-3.5 w-3.5" />
    </span>
  );
}

export function PilotGuideScreen({
  pharmacyId,
  pharmacyName,
  statusLabel,
  phase,
  activatedAtLabel,
  endsAtLabel,
  subscriptionLabel,
  finishedResult,
  services,
  planLabel,
  planSku,
  scope,
  daysRemaining,
  editable,
  steps,
  money,
  prep,
  canStart,
  activationNotes,
  kioskStatus,
  kioskServiceOn,
  kioskDeviceLinked,
  devices,
  availableAssets,
  linkedAsset,
  assetNeedsReassociation,
  trialEndsAt,
  internalTestPharmacy,
  closePreview,
  canClose,
  internalTest,
  history,
}: {
  pharmacyId: string;
  pharmacyName: string;
  statusLabel: string;
  phase: PilotPhase;
  activatedAtLabel: string | null;
  endsAtLabel: string | null;
  subscriptionLabel: string;
  finishedResult: string;
  services: PilotServiceLine[];
  planLabel: string | null;
  planSku: PilotTrialPlanSku | null;
  scope: PilotScope | null;
  daysRemaining: number | null;
  editable: boolean;
  steps: PilotGuideStep[];
  money: PilotMoneyLine[];
  prep: {
    ownerActive: boolean;
    catalogReady: boolean;
    assistantState: 'ready' | 'pending' | 'na';
  };
  canStart: boolean;
  activationNotes: Array<{ title: string; ok: boolean; detail: string }>;
  kioskStatus: string;
  kioskServiceOn: boolean;
  kioskDeviceLinked: boolean;
  devices: Array<{ id: string; name: string; linked: boolean }>;
  availableAssets: Array<{ id: string; assetCode: string; serial: string | null }>;
  linkedAsset: {
    id: string;
    assetCode: string;
    serial: string | null;
    pairedDeviceId: string | null;
  } | null;
  assetNeedsReassociation: boolean;
  trialEndsAt: string | null;
  internalTestPharmacy: boolean;
  closePreview: Array<{ title: string; lines: string[] }>;
  canClose: boolean;
  internalTest: boolean;
  history: Array<{
    id: string;
    concept: ImplantationConcept | string;
    label: string;
    date: string;
    netCents: number;
    taxCents: number;
    totalCents: number;
    statusLabel: string;
    open: boolean;
  }>;
}) {
  const router = useRouter();
  const [step, setStep] = React.useState<PilotGuideStepId>(
    steps.find((item) => item.state === 'pending')?.id ?? 'config'
  );
  const [plan, setPlan] = React.useState<PilotTrialPlanSku>(planSku ?? 'general');
  const [mode, setMode] = React.useState<PilotScope>(scope ?? 'app');
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmStart, setConfirmStart] = React.useState(false);
  const [confirmClose, setConfirmClose] = React.useState(false);
  const [payConcept, setPayConcept] = React.useState<ImplantationConcept | null>(
    null
  );
  const [payDate, setPayDate] = React.useState(
    new Date().toISOString().slice(0, 10)
  );
  const [rectifyId, setRectifyId] = React.useState<string | null>(null);
  const [rectifyReason, setRectifyReason] = React.useState('');
  const [assetId, setAssetId] = React.useState('');
  const [identityOk, setIdentityOk] = React.useState(false);
  const [physicalCondition, setPhysicalCondition] = React.useState('');
  const activeDeviceId = devices.find((device) => device.linked)?.id ?? null;
  const [refundId, setRefundId] = React.useState<string | null>(null);

  async function saveConfig() {
    setBusy('save');
    const result = await savePilotGuideConfigAction({
      pharmacyId,
      planSku: plan,
      scope: mode,
    });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Configuración guardada. Los 15 días no han empezado.');
    router.refresh();
  }

  async function record() {
    if (!payConcept) return;
    setBusy(payConcept);
    const result = await recordPharmacyImplantationPaymentAction({
      pharmacyId,
      concept: payConcept,
      paymentDate: payDate,
      confirmed: true,
    });
    setBusy(null);
    setPayConcept(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(internalTest ? 'Simulación registrada.' : 'Pago registrado.');
    router.refresh();
  }

  async function rectify() {
    if (!rectifyId) return;
    setBusy('rectify');
    const result = await rectifyImplantationPaymentAction({
      pharmacyId,
      paymentId: rectifyId,
      reason: rectifyReason,
    });
    setBusy(null);
    setRectifyId(null);
    setRectifyReason('');
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Pago rectificado. El registro se conserva.');
    router.refresh();
  }

  async function refundSimulation() {
    if (!refundId) return;
    setBusy('refund');
    const result = await simulateImplantationRefundAction({
      pharmacyId,
      paymentId: refundId,
    });
    setRefundId(null);
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Devolución simulada. No hay transferencia.');
    router.refresh();
  }

  async function linkAsset(selectedAssetId = assetId) {
    if (!selectedAssetId || !activeDeviceId) return;
    setBusy('link');
    const result = await linkKioskAssetToDeviceAction({
      assetId: selectedAssetId,
      pharmacyId,
      deviceId: activeDeviceId,
      assignmentKind: internalTestPharmacy ? 'internal_test' : 'pilot_loan',
      identityConfirmed: identityOk,
      expiresAt: trialEndsAt,
    });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? 'Equipo asociado.');
    router.refresh();
  }

  async function convertLoan() {
    if (!linkedAsset) return;
    setBusy('convert');
    const result = await convertKioskAssignmentAction({
      assetId: linkedAsset.id,
      pharmacyId,
      assignmentKind: internalTestPharmacy ? 'internal_test' : 'definitive',
      depositStatus: internalTestPharmacy ? 'none' : 'applied',
    });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? 'Cesión actualizada.');
    router.refresh();
  }

  async function receiveBack() {
    if (!linkedAsset) return;
    setBusy('receive');
    const result = await receiveReturnedKioskAction({
      assetId: linkedAsset.id,
      pharmacyId,
      physicalCondition,
      depositStatus: internalTestPharmacy ? 'none' : 'refund_due',
    });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message ?? 'Recepción registrada.');
    router.refresh();
  }

  async function toggleTest() {
    setBusy('test');
    const result = await setPharmacyInternalTestAction({
      pharmacyId,
      enabled: !internalTest,
    });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  }

  async function startPilot() {
    if (!planSku) return;
    setBusy('start');
    setConfirmStart(false);
    const result = await activateCommercialTrialAction(pharmacyId, planSku);
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Piloto iniciado. Cuentan 15 días.');
    router.refresh();
  }

  async function closePilot() {
    setBusy('close');
    setConfirmClose(false);
    const result = await endCommercialTrialAction(
      pharmacyId,
      'Cierre sin contratación'
    );
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Piloto cerrado sin contratación.');
    router.refresh();
  }

  const current = steps.find((item) => item.id === step) ?? steps[0];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">Gestionar piloto</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{pharmacyName}</h1>
            {internalTest ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                Farmacia de pruebas internas
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {statusLabel}
            {planLabel ? ` · ${planLabel}` : ''}
            {scope === 'app'
              ? ' · Solo aplicación'
              : scope === 'app_kiosk'
                ? ' · Aplicación y kiosko'
                : ''}
            {daysRemaining != null ? ` · ${daysRemaining} días restantes` : ''}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href={`/farmacias/${pharmacyId}`}>Volver a la ficha</Link>
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <ol className="flex gap-2 overflow-x-auto lg:flex-col">
          {steps.map((item, index) => (
            <li key={item.id} className="min-w-[180px] lg:min-w-0">
              <button
                type="button"
                onClick={() => setStep(item.id)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left',
                  step === item.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-card'
                )}
              >
                <StepMark state={item.state} />
                <span>
                  <span className="block text-xs text-muted-foreground">
                    {index + 1}.{' '}
                    {item.state === 'done'
                      ? 'Hecho'
                      : item.state === 'na'
                        ? 'No aplica'
                        : 'Pendiente'}
                  </span>
                  <span className="block text-sm font-medium">{item.title}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{current?.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{current?.detail}</p>

          {step === 'config' ? (
            <div className="mt-5 space-y-4">
              <div className="grid gap-2 sm:grid-cols-3">
                {PLANS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!editable || busy != null}
                    onClick={() => setPlan(value)}
                    className={cn(
                      'rounded-lg border px-3 py-3 text-sm font-medium',
                      plan === value
                        ? 'border-primary bg-primary/10'
                        : 'border-border'
                    )}
                  >
                    {commercialPlanLabel(value)}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    ['app', 'Solo aplicación'],
                    ['app_kiosk', 'Aplicación y kiosko'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!editable || busy != null}
                    onClick={() => setMode(value)}
                    className={cn(
                      'rounded-lg border px-3 py-3 text-sm font-medium',
                      mode === value
                        ? 'border-primary bg-primary/10'
                        : 'border-border'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {editable ? (
                <Button type="button" disabled={busy != null} onClick={() => void saveConfig()}>
                  {busy === 'save' ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : null}
                  Guardar sin iniciar los 15 días
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Esta configuración ya no se modifica.
                </p>
              )}
            </div>
          ) : null}

          {step === 'economics' ? (
            <div className="mt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-3">
                <p className="text-sm">
                  {internalTest
                    ? 'Farmacia de pruebas internas. Los pagos se simulan y no cuentan como ingreso, factura ni plaza.'
                    : 'Farmacia real. Los pagos registrados cuentan en la contratación.'}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy != null}
                  onClick={() => void toggleTest()}
                >
                  {internalTest ? 'Quitar marca de pruebas' : 'Marcar como pruebas'}
                </Button>
              </div>
              {money.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Guarda primero la modalidad.
                </p>
              ) : (
                money.map((line) => (
                  <div
                    key={line.concept}
                    className="space-y-1 rounded-lg border border-border px-3 py-3 text-sm"
                  >
                    <p className="font-medium">{line.label}</p>
                    <p>Base imponible {formatCentsEur(line.netCents)}</p>
                    <p>IVA {formatCentsEur(line.taxCents)}</p>
                    <p>Total previsto {formatCentsEur(line.totalCents)}</p>
                    <p>Abonado {formatCentsEur(line.paidCents)}</p>
                    <p className="font-medium">
                      Pendiente {formatCentsEur(line.pendingCents)}
                    </p>
                    {line.pendingCents === 0 &&
                    line.excessCents === 0 &&
                    line.activeCount > 0 ? (
                      <p className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        {internalTest ? 'Pago simulado' : 'Pagado'}
                      </p>
                    ) : null}
                    {line.excessCents > 0 ? (
                      <p className="text-amber-700">
                        Hay {formatCentsEur(line.excessCents)} de más
                        {line.activeCount > 1
                          ? '. Hay más de un pago de este concepto.'
                          : '.'}
                      </p>
                    ) : null}
                  </div>
                ))
              )}
              <p className="text-sm text-muted-foreground">
                Durante el piloto no hay cuota mensual. La fianza no es un ingreso.
              </p>
              {scope ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      busy != null ||
                      money.some(
                        (line) =>
                          line.concept === 'app_setup' &&
                          line.pendingCents === 0 &&
                          line.excessCents === 0 &&
                          line.activeCount > 0
                      )
                    }
                    onClick={() => setPayConcept('app_setup')}
                  >
                    Registrar implantación
                  </Button>
                  {scope === 'app_kiosk' ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        busy != null ||
                        money.some(
                          (line) =>
                            line.concept === 'kiosk_deposit' &&
                            line.pendingCents === 0 &&
                            line.excessCents === 0 &&
                            line.activeCount > 0
                        )
                      }
                      onClick={() => setPayConcept('kiosk_deposit')}
                    >
                      Registrar fianza
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <div>
                <h3 className="text-sm font-semibold">Historial</h3>
                {history.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Todavía no hay pagos.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                    {history.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <div>
                          <p className="font-medium">
                            {item.date} · {item.label} · {item.statusLabel}
                          </p>
                          <p className="text-muted-foreground">
                            Base {formatCentsEur(item.netCents)} · IVA{' '}
                            {formatCentsEur(item.taxCents)} · Total{' '}
                            {formatCentsEur(item.totalCents)}
                          </p>
                        </div>
                        {item.open ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRectifyReason('');
                              setRectifyId(item.id);
                            }}
                          >
                            Rectificar
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}

          {step === 'prep' ? (
            <ul className="mt-5 space-y-3">
              <PrepLink
                done={prep.ownerActive}
                label="Titular activo"
                href={`/farmacias/${pharmacyId}?tab=usuarios`}
              />
              <PrepLink
                done={prep.catalogReady}
                label="Catálogo"
                href={`/farmacias/${pharmacyId}?tab=catalogo`}
              />
              <PrepLink
                done={prep.assistantState !== 'pending'}
                label={
                  prep.assistantState === 'na'
                    ? 'Asistente: no hace falta en este plan'
                    : 'Configuración del asistente'
                }
                href={`/farmacias/${pharmacyId}?tab=asistente`}
              />
            </ul>
          ) : null}

          {step === 'activation' ? (
            <div className="mt-5 space-y-4">
              {phase === 'prepared' || phase === 'unprepared' ? (
                <>
                  <ul className="space-y-2">
                    {activationNotes.length === 0 ? (
                      <li className="text-sm text-muted-foreground">
                        Guarda la configuración para ver los requisitos.
                      </li>
                    ) : (
                      activationNotes.map((note) => (
                        <li
                          key={note.title}
                          className={
                            note.ok
                              ? 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950'
                              : 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950'
                          }
                        >
                          <span className="font-medium">
                            {note.ok ? 'Completado' : 'Pendiente'} · {note.title}
                          </span>
                          <span className="mt-0.5 block">{note.detail}</span>
                        </li>
                      ))
                    )}
                  </ul>
                  <Button
                    type="button"
                    disabled={!canStart || busy != null}
                    onClick={() => setConfirmStart(true)}
                  >
                    Iniciar los 15 días
                  </Button>
                </>
              ) : (
                <PilotPhaseSummary
                  phase={phase}
                  statusLabel={statusLabel}
                  planLabel={planLabel}
                  scope={scope}
                  daysRemaining={daysRemaining}
                  activatedAtLabel={activatedAtLabel}
                  endsAtLabel={endsAtLabel}
                  subscriptionLabel={subscriptionLabel}
                  finishedResult={finishedResult}
                  services={services}
                />
              )}
            </div>
          ) : null}

          {step === 'kiosk' ? (
            <div className="mt-5 space-y-3">
              {scope !== 'app_kiosk' ? (
                <p className="text-sm text-muted-foreground">
                  No hay kiosko en este piloto.
                </p>
              ) : (
                <>
                  <KioskFact
                    done={kioskServiceOn}
                    title="Servicio"
                    detail={kioskStatus}
                  />
                  <KioskFact
                    done={kioskDeviceLinked}
                    title="Dispositivo"
                    detail={
                      kioskDeviceLinked
                        ? devices
                            .filter((device) => device.linked)
                            .map((device) => device.name)
                            .join(', ') || 'Vinculado'
                        : 'Ningún dispositivo vinculado.'
                    }
                  />
                  <KioskFact
                    done={Boolean(linkedAsset) && !assetNeedsReassociation}
                    title="Equipo físico KSK"
                    detail={
                      linkedAsset && assetNeedsReassociation
                        ? `${linkedAsset.assetCode} · serie ${linkedAsset.serial ?? 'pendiente'}. Asociado a un dispositivo revocado.`
                        : linkedAsset
                          ? `${linkedAsset.assetCode} · serie ${linkedAsset.serial ?? 'pendiente'}`
                          : 'Ningún equipo KSK asociado.'
                    }
                  />
                  {devices.some((device) => !device.linked) ? (
                    <ul className="space-y-2">
                      {devices
                        .filter((device) => !device.linked)
                        .map((device) => (
                          <li key={device.id} className="text-sm text-muted-foreground">
                            {device.name} · Revocado
                          </li>
                        ))}
                    </ul>
                  ) : null}
                  {assetNeedsReassociation && linkedAsset && activeDeviceId ? (
                    <div className="space-y-2 rounded-lg border border-border px-3 py-3">
                      <p className="text-sm font-medium">
                        Reasociar {linkedAsset.assetCode} al dispositivo activo
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Se conserva el mismo equipo físico y el mismo código
                        KSK. El dispositivo revocado queda en el historial. No
                        hace falta volver a emparejar.
                      </p>
                      <label className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={identityOk}
                          onChange={(event) => setIdentityOk(event.target.checked)}
                        />
                        He comprobado el código KSK y el número de serie del
                        equipo físico.
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!identityOk || busy != null}
                        onClick={() => void linkAsset(linkedAsset.id)}
                      >
                        Reasociar sin volver a emparejar
                      </Button>
                    </div>
                  ) : null}
                  {!linkedAsset && activeDeviceId ? (
                    <div className="space-y-2 rounded-lg border border-border px-3 py-3">
                      <p className="text-sm font-medium">Asociar equipo existente</p>
                      <select
                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                        value={assetId}
                        onChange={(event) => setAssetId(event.target.value)}
                      >
                        <option value="">Elige un KSK disponible</option>
                        {availableAssets.map((asset) => (
                          <option key={asset.id} value={asset.id}>
                            {asset.assetCode} · serie {asset.serial ?? 'pendiente'}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={identityOk}
                          onChange={(event) => setIdentityOk(event.target.checked)}
                        />
                        He comprobado el código KSK y el número de serie del equipo físico.
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!assetId || !identityOk || busy != null}
                        onClick={() => void linkAsset()}
                      >
                        Asociar sin volver a emparejar
                      </Button>
                    </div>
                  ) : null}
                  <Button asChild variant="outline">
                    <Link href={`/farmacias/${pharmacyId}?tab=kiosko`}>
                      Abrir kiosko
                    </Link>
                  </Button>
                </>
              )}
            </div>
          ) : null}

          {step === 'close' ? (
            <div className="mt-5 space-y-4">
              {closePreview.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Guarda la modalidad para ver el cierre.
                </p>
              ) : (
                closePreview.map((item) => (
                  <div key={item.title} className="rounded-lg border border-border px-3 py-3">
                    <p className="text-sm font-medium">{item.title}</p>
                    {item.lines.map((line) => (
                      <p key={line} className="text-sm text-muted-foreground">
                        {line}
                      </p>
                    ))}
                  </div>
                ))
              )}
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <Link
                    href={`/tarifas?tab=simulador&pharmacyId=${encodeURIComponent(pharmacyId)}`}
                  >
                    Preparar contratación
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canClose || busy != null}
                  onClick={() => setConfirmClose(true)}
                >
                  Cerrar sin contratación
                </Button>
                {linkedAsset && scope === 'app_kiosk' ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy != null}
                      onClick={() => void convertLoan()}
                    >
                      Convertir cesión en instalación definitiva
                    </Button>
                    <label className="block text-sm">
                      Estado físico al recibir
                      <input
                        className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2"
                        value={physicalCondition}
                        onChange={(event) => setPhysicalCondition(event.target.value)}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy != null || physicalCondition.trim().length < 3}
                      onClick={() => void receiveBack()}
                    >
                      Registrar recepción y devolver a disponible
                    </Button>
                  </>
                ) : null}
                {internalTest
                  ? history
                      .filter(
                        (item) => item.concept === 'kiosk_deposit' && item.open
                      )
                      .map((item) => (
                        <Button
                          key={item.id}
                          type="button"
                          variant="outline"
                          disabled={busy != null}
                          onClick={() => setRefundId(item.id)}
                        >
                          Registrar devolución simulada de la fianza
                        </Button>
                      ))
                  : null}
              </div>
              {internalTest ? (
                <p className="text-sm text-muted-foreground">
                  La contratación, la compensación y la devolución de esta
                  farmacia son simuladas. No cierran el piloto ni generan
                  factura, cobro o contrato.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      <AlertDialog open={confirmStart} onOpenChange={setConfirmStart}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Iniciar los 15 días?</AlertDialogTitle>
            <AlertDialogDescription>
              El contador empieza ahora. No se genera ningún cobro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void startPilot()}>
              Iniciar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar sin contratación?</AlertDialogTitle>
            <AlertDialogDescription>
              El piloto termina. No se inicia otro contador ni se crea un piloto nuevo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void closePilot()}>
              Cerrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={refundId != null}
        onOpenChange={(open) => {
          if (!open) setRefundId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar devolución simulada</AlertDialogTitle>
            <AlertDialogDescription>
              La fianza queda como devuelta solo en la simulación. No hay
              transferencia, factura ni cierre del piloto.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void refundSimulation()}>
              Confirmar simulación
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={payConcept != null}
        onOpenChange={(open) => {
          if (!open) setPayConcept(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar pago</AlertDialogTitle>
            <AlertDialogDescription>
              {payConcept
                ? `Base ${formatCentsEur(implantationCharge(payConcept).netCents)}, IVA ${formatCentsEur(implantationCharge(payConcept).taxCents)}, total ${formatCentsEur(implantationCharge(payConcept).totalCents)}. `
                : ''}
              {internalTest
                ? 'Es una simulación y no genera ingreso ni factura.'
                : 'No se emite factura ni se cobra por pasarela.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="block text-sm">
            Fecha
            <input
              type="date"
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2"
              value={payDate}
              onChange={(event) => setPayDate(event.target.value)}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void record()}>
              Confirmar registro
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={rectifyId != null}
        onOpenChange={(open) => {
          if (!open) setRectifyId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rectificar pago</AlertDialogTitle>
            <AlertDialogDescription>
              El pago deja de contar. El registro y el motivo se conservan. No
              se hace una devolución.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="block text-sm">
            Motivo
            <textarea
              className="mt-1 min-h-20 w-full rounded-md border border-border bg-background px-3 py-2"
              value={rectifyReason}
              onChange={(event) => setRectifyReason(event.target.value)}
            />
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void rectify()}>
              Rectificar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PilotPhaseSummary({
  phase,
  statusLabel,
  planLabel,
  scope,
  daysRemaining,
  activatedAtLabel,
  endsAtLabel,
  subscriptionLabel,
  finishedResult,
  services,
}: {
  phase: PilotPhase;
  statusLabel: string;
  planLabel: string | null;
  scope: PilotScope | null;
  daysRemaining: number | null;
  activatedAtLabel: string | null;
  endsAtLabel: string | null;
  subscriptionLabel: string;
  finishedResult: string;
  services: PilotServiceLine[];
}) {
  const modality =
    scope === 'app'
      ? 'Solo aplicación'
      : scope === 'app_kiosk'
        ? 'Aplicación y kiosko'
        : 'Sin modalidad';
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border px-3 py-3 text-sm">
        <p className="font-medium">
          {phase === 'finished' ? 'Resumen histórico' : 'Resumen de activación'}
        </p>
        <p className="mt-2">Estado: {statusLabel}</p>
        <p>Plan: {planLabel ?? 'Sin plan'}</p>
        <p>Modalidad: {modality}</p>
        <p>Suscripción: {subscriptionLabel}</p>
        <p>Activación: {activatedAtLabel ?? 'Sin fecha'}</p>
        <p>Fin: {endsAtLabel ?? 'Sin fecha'}</p>
        {phase === 'active' ? (
          <p>
            Días restantes:{' '}
            {daysRemaining == null ? 'No disponible' : daysRemaining}
          </p>
        ) : (
          <p>{finishedResult}</p>
        )}
      </div>
      <div>
        <h3 className="text-sm font-semibold">Estado de los servicios</h3>
        <ul className="mt-2 space-y-2">
          {services.map((service) => (
            <li
              key={service.key}
              className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
            >
              <span>{service.label}</span>
              <span className="font-medium">{service.statusLabel}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function KioskFact({
  done,
  title,
  detail,
}: {
  done: boolean;
  title: string;
  detail: string;
}) {
  return (
    <div
      className={
        done
          ? 'rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-950'
          : 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950'
      }
    >
      <p className="font-medium">
        {done ? 'Hecho' : 'Pendiente'} · {title}
      </p>
      <p className="mt-0.5">{detail}</p>
    </div>
  );
}

function PrepLink({
  done,
  label,
  href,
}: {
  done: boolean;
  label: string;
  href: string;
}) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm">
        <span className="font-medium">{done ? 'Hecho' : 'Pendiente'}</span>
        {' · '}
        {label}
      </p>
      <Button asChild size="sm" variant="outline">
        <Link href={href}>Abrir</Link>
      </Button>
    </li>
  );
}
