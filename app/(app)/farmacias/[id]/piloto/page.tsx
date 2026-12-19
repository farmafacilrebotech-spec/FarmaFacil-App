import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PilotGuideScreen } from '@/components/pharmacies/pilot-guide-screen';
import { hasPlatformPermission } from '@/lib/auth/platform';
import {
  IMPLANTATION_CONCEPTS,
  type ImplantationConcept,
} from '@/lib/commercial/implantation-payments';
import {
  buildPilotGuide,
  pilotClosePreview,
  type PilotGuidePayment,
} from '@/lib/commercial/pilot-guide';
import type { PilotScope } from '@/lib/commercial/pilot-economics';
import {
  fetchTrialReadiness,
  type PilotTrialPlanSku,
} from '@/lib/commercial/pilots-queries';
import { commercialPlanLabel } from '@/lib/commercial/commercial-plan-labels';
import {
  presentTrialReadiness,
  trialStatusLabelEs,
} from '@/lib/commercial/readiness-presentation';
import {
  classifyPilotSubscription,
  formatPilotDateTime,
  kioskServiceEnabled,
  pilotFinishedResult,
  pilotPhase,
  pilotServiceLines,
  pilotSubscriptionLabel,
} from '@/lib/commercial/pilot-phase';
import { listPharmacyImplantationPaymentsAction } from '@/app/(app)/farmacias/implantation-actions';
import { getPharmacyKioskEntitlement } from '@/lib/kiosk/entitlement';
import { kioskCommercialUiCopy } from '@/lib/kiosk/entitlement-status';
import { listPharmacyKioskDevices } from '@/lib/kiosk/devices';
import {
  kioskAssetLinkedToActiveDevice,
  kioskAssetNeedsReassociation,
} from '@/lib/kiosk-inventory/reassociate';
import {
  getPharmacyById,
  getPharmacySubscription,
  listPharmacyMembers,
} from '@/lib/pharmacies/queries';
import { createClient } from '@/lib/supabase/server';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

function asPlan(value: string | null | undefined): PilotTrialPlanSku | null {
  if (
    value === 'general' ||
    value === 'personalized' ||
    value === 'ai_personalized'
  ) {
    return value;
  }
  return null;
}

function asScope(value: unknown): PilotScope | null {
  return value === 'app' || value === 'app_kiosk' ? value : null;
}

export default async function PharmacyPilotGuidePage({
  params,
}: {
  params: { id: string };
}) {
  const pharmacy = await getPharmacyById(params.id);
  if (!pharmacy) notFound();

  const allowed = await hasPlatformPermission('platform.commercial_trials.manage');
  if (!allowed.ok) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-10">
        <h1 className="text-xl font-semibold">Gestionar piloto</h1>
        <p className="text-sm text-muted-foreground">
          No tienes permiso para gestionar pilotos.
        </p>
        <Button asChild variant="outline">
          <Link href={`/farmacias/${pharmacy.id}`}>Volver a la ficha</Link>
        </Button>
      </div>
    );
  }

  const supabase = createClient();
  const [
    trialResult,
    settingsResult,
    paymentsResult,
    members,
    kiosk,
    devices,
    subscription,
    entitlementResult,
  ] = await Promise.all([
      supabase
        .from('pharmacy_commercial_trials')
        .select('id, status, trial_plan_sku, activated_at, ends_at')
        .eq('pharmacy_id', pharmacy.id)
        .order('created_at', { ascending: false })
        .limit(1),
      supabase
        .from('pharmacy_settings')
        .select('extra')
        .eq('pharmacy_id', pharmacy.id)
        .maybeSingle(),
      listPharmacyImplantationPaymentsAction(pharmacy.id),
      listPharmacyMembers(pharmacy.id).catch(() => []),
      getPharmacyKioskEntitlement(pharmacy.id),
      listPharmacyKioskDevices(pharmacy.id),
      getPharmacySubscription(pharmacy.id),
      supabase
        .from('pharmacy_entitlements')
        .select('status, modules(key)')
        .eq('pharmacy_id', pharmacy.id),
    ]);

  const trial = trialResult.data?.[0] as
    | {
        status: string;
        trial_plan_sku: string | null;
        activated_at: string | null;
        ends_at: string | null;
      }
    | undefined;
  const planSku = asPlan(trial?.trial_plan_sku);
  const extra = settingsResult.data?.extra;
  const extraObject =
    extra && typeof extra === 'object' && !Array.isArray(extra)
      ? (extra as Record<string, unknown>)
      : null;
  const scope = asScope(extraObject?.pilot_scope);
  const internalTest = extraObject?.internal_test === true;
  const { data: linkedAssetRow } = await supabase
    .from('kiosk_assets')
    .select('id, asset_code, equipment_serial, paired_device_id')
    .eq('current_pharmacy_id', pharmacy.id)
    .eq('status', 'assigned')
    .maybeSingle();
  const { data: availableAssetRows } = await supabase
    .from('kiosk_assets')
    .select('id, asset_code, equipment_serial')
    .in('status', ['warehouse', 'pending_identification'])
    .is('current_pharmacy_id', null)
    .order('asset_code');
  const activeDeviceId = devices.ok
    ? (devices.devices.find((device) => device.status === 'active')?.id ?? null)
    : null;
  const linkedAsset = linkedAssetRow
    ? {
        id: String(linkedAssetRow.id),
        assetCode: String(linkedAssetRow.asset_code),
        serial: (linkedAssetRow.equipment_serial as string | null) ?? null,
        pairedDeviceId:
          (linkedAssetRow.paired_device_id as string | null) ?? null,
      }
    : null;
  const assetLinkedToActiveDevice = kioskAssetLinkedToActiveDevice({
    assetAssignedToPharmacy: Boolean(linkedAsset),
    pairedDeviceId: linkedAsset?.pairedDeviceId,
    activeDeviceId,
  });
  const assetNeedsReassociation = kioskAssetNeedsReassociation({
    assetAssignedToPharmacy: Boolean(linkedAsset),
    pairedDeviceId: linkedAsset?.pairedDeviceId,
    activeDeviceId,
  });
  const availableAssets = (availableAssetRows ?? []).map((row) => ({
    id: String(row.id),
    assetCode: String(row.asset_code),
    serial: (row.equipment_serial as string | null) ?? null,
  }));
  const readiness = trial ? await fetchTrialReadiness(pharmacy.id) : null;
  const checks = readiness && readiness.ok ? readiness.checks : [];
  const ownerFromMembers = members.some(
    (member) =>
      member.role.key === 'PHARMACY_OWNER' &&
      member.status === 'active' &&
      Boolean(member.accepted_at)
  );
  const ownerCheck = checks.find((check) => check.key === 'owner_active');
  const catalogKey = planSku === 'general' ? 'generic_catalog' : 'own_catalog';
  const catalogCheck = checks.find((check) => check.key === catalogKey);
  const assistantCheck = checks.find(
    (check) => check.key === 'assistant_settings_prepared'
  );
  const payments: PilotGuidePayment[] = paymentsResult.ok
    ? paymentsResult.payments
        .filter(
          (row): row is typeof row & { concept: PilotGuidePayment['concept'] } =>
            row.concept === 'app_setup' ||
            row.concept === 'kiosk_deposit' ||
            row.concept === 'kiosk_customization'
        )
        .map((row) => ({
          concept: row.concept,
          amountPaidCents: row.amountPaidCents,
          paymentStatus: row.paymentStatus,
          isSimulation: row.isSimulation,
        }))
    : [];
  const guide = buildPilotGuide({
    trialStatus: trial?.status ?? null,
    planSku,
    scope,
    payments,
    includeSimulation: internalTest,
    ownerActive: ownerCheck ? ownerCheck.ok : ownerFromMembers,
    catalogReady: catalogCheck
      ? catalogCheck.ok || catalogCheck.severity === 'na'
      : false,
    assistantReady:
      planSku === 'ai_personalized'
        ? Boolean(assistantCheck?.ok)
        : null,
    requirementsReady: Boolean(readiness && readiness.ok && readiness.ready),
    kioskServiceEnabled: kioskServiceEnabled(kiosk.uiState),
    kioskDeviceLinked: devices.ok
      ? devices.devices.some((device) => device.status === 'active')
      : false,
    kioskAssetLinked: assetLinkedToActiveDevice,
  });
  const phase = pilotPhase(trial?.status ?? null);
  const presented =
    phase === 'prepared' && readiness && readiness.ok
      ? presentTrialReadiness({
          pharmacyId: pharmacy.id,
          ready: readiness.ready,
          checks: readiness.checks,
          trialPlanSku: planSku,
          catalogMode: readiness.catalogMode,
        })
      : null;
  const subscriptionKind = classifyPilotSubscription(subscription?.status);
  const entitlementRows = (entitlementResult.data ?? []).flatMap((row) => {
    const mod = row.modules as { key?: string } | { key?: string }[] | null;
    const key = Array.isArray(mod) ? mod[0]?.key : mod?.key;
    if (!key) return [];
    return [{ key, status: (row.status as string | null) ?? null }];
  });
  const daysRemaining =
    trial &&
    (trial.status === 'active' || trial.status === 'extended') &&
    trial.ends_at
      ? Math.ceil(
          (new Date(trial.ends_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
        )
      : null;

  return (
    <PilotGuideScreen
      pharmacyId={pharmacy.id}
      pharmacyName={pharmacy.name}
      statusLabel={trial ? trialStatusLabelEs(trial.status) : 'Sin preparar'}
      phase={phase}
      activatedAtLabel={formatPilotDateTime(trial?.activated_at)}
      endsAtLabel={formatPilotDateTime(trial?.ends_at)}
      subscriptionLabel={pilotSubscriptionLabel(subscriptionKind)}
      finishedResult={pilotFinishedResult(trial?.status)}
      services={pilotServiceLines({
        subscriptionKind,
        entitlements: entitlementRows,
        scope,
      })}
      planLabel={planSku ? commercialPlanLabel(planSku) : null}
      planSku={planSku}
      scope={scope}
      daysRemaining={daysRemaining}
      editable={guide.editable}
      steps={guide.steps}
      money={guide.money}
      prep={{
        ownerActive: ownerCheck ? ownerCheck.ok : ownerFromMembers,
        catalogReady: catalogCheck
          ? catalogCheck.ok || catalogCheck.severity === 'na'
          : false,
        assistantState:
          planSku !== 'ai_personalized'
            ? 'na'
            : assistantCheck?.ok
              ? 'ready'
              : 'pending',
      }}
      canStart={
        trial?.status === 'ready' &&
        Boolean(readiness && readiness.ok && readiness.ready)
      }
      activationNotes={
        phase === 'prepared'
          ? (presented?.checks ?? [])
              .filter((check) => check.severity !== 'na')
              .map((check) => ({
                title: check.title,
                ok: check.severity === 'ok',
                detail: check.explanation,
              }))
          : []
      }
      kioskStatus={
        trial?.status === 'ready' && kiosk.uiState === 'not_contracted'
          ? 'Pendiente de activación'
          : kioskCommercialUiCopy(kiosk.uiState).title
      }
      kioskServiceOn={kioskServiceEnabled(kiosk.uiState)}
      kioskDeviceLinked={
        devices.ok
          ? devices.devices.some((device) => device.status === 'active')
          : false
      }
      devices={
        devices.ok
          ? devices.devices.map((device) => ({
              id: device.id,
              name: device.displayName,
              linked: device.status === 'active',
            }))
          : []
      }
      availableAssets={availableAssets}
      linkedAsset={linkedAsset}
      assetNeedsReassociation={assetNeedsReassociation}
      trialEndsAt={trial?.ends_at ?? null}
      internalTestPharmacy={internalTest}
      closePreview={scope ? pilotClosePreview(scope) : []}
      canClose={trial?.status === 'active' || trial?.status === 'extended'}
      internalTest={internalTest}
      history={(paymentsResult.ok ? paymentsResult.payments : []).map((row) => ({
        id: row.id,
        concept: row.concept,
        label:
          IMPLANTATION_CONCEPTS[row.concept as ImplantationConcept]?.label ??
          row.concept,
        date: row.paymentDate,
        netCents: row.netCents,
        taxCents: row.taxCents,
        totalCents: row.totalCents,
        statusLabel:
          row.paymentStatus === 'void'
            ? 'Rectificado'
            : row.paymentStatus === 'refunded'
              ? 'Devuelto'
              : row.isSimulation
                ? 'Simulación'
                : 'Registrado',
        open: row.paymentStatus !== 'void' && row.paymentStatus !== 'refunded',
      }))}
    />
  );
}
