'use client';

import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import {
  setPharmacyAssistantEntitlementAction,
  type AssistantEntitlementAction,
} from '@/app/(app)/farmacias/assistant-entitlement-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { assistantCommercialActionsForUi } from '@/lib/kiosk/assistant/entitlement-actions-ui';
import type {
  AssistantCommercialUiState,
  AssistantEntitlementRecord,
} from '@/lib/kiosk/assistant/entitlement-status';

function defaultDemoEndLocal(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function stateLabel(uiState: AssistantCommercialUiState): string {
  switch (uiState) {
    case 'demo_active':
      return 'Habilitado en prueba';
    case 'demo_expired':
      return 'Prueba caducada';
    case 'contracted_active':
      return 'Servicio contratado';
    case 'suspended':
      return 'Suspendido';
    case 'cancelled':
      return 'Desactivado';
    default:
      return 'Sin modalidad comercial';
  }
}

export function AssistantEntitlementAdminPanel({
  pharmacyId,
  uiState,
  entitlement,
  usageRequestCount = 0,
  usagePeriodYm = '',
  voiceDictationEnabled = false,
  customerPortalFlagEnabled = false,
  openAiConfigured = false,
  consultChannelEligible = false,
}: {
  pharmacyId: string;
  uiState: AssistantCommercialUiState;
  entitlement: AssistantEntitlementRecord | null;
  usageRequestCount?: number;
  usagePeriodYm?: string;
  /** Flag de entorno ASSISTANT_VOICE_DICTATION (no es modalidad comercial). */
  voiceDictationEnabled?: boolean;
  /** Flag de entorno / staging para canal /e. */
  customerPortalFlagEnabled?: boolean;
  /** OPENAI_API_KEY presente en el entorno (disponibilidad técnica). */
  openAiConfigured?: boolean;
  /** Contrato activo o piloto ai_personalized vigente. */
  consultChannelEligible?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<AssistantEntitlementAction | null>(
    null
  );
  const [demoEndsAt, setDemoEndsAt] = React.useState(defaultDemoEndLocal);
  const [monthlyLimit, setMonthlyLimit] = React.useState(
    String(entitlement?.monthlyRequestLimit ?? 1000)
  );
  const [pharmacistConsult, setPharmacistConsult] = React.useState(
    entitlement?.pharmacistConsultEnabled ?? false
  );
  const [reason, setReason] = React.useState('');

  React.useEffect(() => {
    setMonthlyLimit(String(entitlement?.monthlyRequestLimit ?? 1000));
    setPharmacistConsult(entitlement?.pharmacistConsultEnabled ?? false);
  }, [entitlement]);

  const actions = assistantCommercialActionsForUi(uiState);
  const moduleCommerciallyActive =
    uiState === 'demo_active' || uiState === 'contracted_active';

  async function run(
    action: AssistantEntitlementAction,
    opts?: { limit?: number; consult?: boolean }
  ) {
    setBusy(action);
    const limit = opts?.limit ?? Number(monthlyLimit);
    const result = await setPharmacyAssistantEntitlementAction({
      pharmacyId,
      action,
      monthlyRequestLimit:
        action === 'activate_demo' ||
        action === 'activate_contracted' ||
        action === 'update_limits'
          ? Number.isFinite(limit)
            ? limit
            : null
          : null,
      endsAt:
        action === 'activate_demo' ? new Date(demoEndsAt).toISOString() : null,
      pharmacistConsultEnabled:
        action === 'activate_contracted' || action === 'update_limits'
          ? (opts?.consult ?? pharmacistConsult)
          : null,
      reason: reason.trim() || null,
    });
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message);
    router.refresh();
  }

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">
          Asistente virtual — gestión comercial (SuperAdmin)
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Add-on independiente. La demo no se concede automáticamente. No
          registra cobros. Separado de la disponibilidad técnica de la IA.
        </p>
      </div>

      <div className="rounded-lg border border-border/80 bg-muted/40 px-3 py-2 text-sm">
        <p className="font-medium text-foreground">
          Estado comercial:{' '}
          <span className="inline-flex rounded-full bg-foreground/10 px-2 py-0.5 text-xs font-semibold">
            {stateLabel(uiState)}
          </span>
        </p>
        {uiState === 'demo_active' && entitlement?.endsAt ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Vencimiento de la prueba:{' '}
            {new Date(entitlement.endsAt).toLocaleString('es-ES')}
          </p>
        ) : null}
        {uiState === 'demo_active' ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Habilitado en prueba. No es un servicio contratado y no genera cobro.
          </p>
        ) : null}
        {uiState === 'contracted_active' ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Servicio contratado. No es una prueba y no tiene vencimiento de demo.
          </p>
        ) : null}
        <p className="mt-0.5 text-xs text-muted-foreground">
          Límite mensual: {entitlement?.monthlyRequestLimit ?? '—'} consultas
          {usagePeriodYm
            ? ` · Uso ${usagePeriodYm}: ${usageRequestCount}`
            : ''}
        </p>
      </div>

      <div className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Canales y disponibilidad</p>
        <ul className="mt-1 space-y-0.5">
          <li>
            Kiosko:{' '}
            {moduleCommerciallyActive ? 'habilitado (módulo)' : 'sin módulo'}
          </li>
          <li>
            Aplicación cliente (/e):{' '}
            {moduleCommerciallyActive && customerPortalFlagEnabled
              ? 'habilitado (módulo + flag entorno)'
              : moduleCommerciallyActive
                ? 'módulo OK; flag de entorno desactivado'
                : 'sin módulo'}
          </li>
          <li>
            Dictado por voz:{' '}
            {voiceDictationEnabled
              ? 'flag de entorno activo'
              : 'flag de entorno desactivado'}
          </li>
          <li>
            Motor IA (clave OpenAI):{' '}
            {openAiConfigured
              ? 'configurado en este entorno'
              : 'no configurado (sin llamadas)'}
          </li>
        </ul>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {actions.showDemoEndsAtField ? (
          <div className="space-y-1.5">
            <Label htmlFor="assistant-demo-end">Vencimiento demo</Label>
            <Input
              id="assistant-demo-end"
              type="datetime-local"
              value={demoEndsAt}
              onChange={(e) => setDemoEndsAt(e.target.value)}
            />
          </div>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor="assistant-limit">Límite mensual (consultas)</Label>
          <Input
            id="assistant-limit"
            type="number"
            min={1}
            max={1000000}
            value={monthlyLimit}
            onChange={(e) => setMonthlyLimit(e.target.value)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="assistant-reason">Motivo (opcional)</Label>
          <Input
            id="assistant-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="p. ej. piloto comercial, cortesía…"
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 sm:col-span-2">
          <div>
            <p className="text-sm font-medium">Consultas al farmacéutico</p>
            <p className="text-xs text-muted-foreground">
              Canal digital en el área cliente (con cuenta). Disponible en el
              plan IA contratado y en el piloto personalizado vigente. El
              historial permanece en la bandeja de la farmacia.
            </p>
          </div>
          <Switch
            checked={pharmacistConsult}
            onCheckedChange={setPharmacistConsult}
            disabled={
              !(
                uiState === 'contracted_active' ||
                (uiState === 'demo_active' && consultChannelEligible)
              ) && busy == null
            }
          />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Cambio de estado
        </p>
        <div className="flex flex-wrap gap-2">
          {actions.showActivateDemo ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy != null}
              onClick={() =>
                void run('activate_demo', {
                  limit: Number(monthlyLimit) || 50,
                })
              }
            >
              {busy === 'activate_demo' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Habilitar en prueba
            </Button>
          ) : null}
          {actions.showActivateContracted ? (
            <Button
              type="button"
              disabled={busy != null}
              onClick={() =>
                void run('activate_contracted', {
                  limit: Number(monthlyLimit) || 1000,
                  consult: pharmacistConsult,
                })
              }
            >
              {busy === 'activate_contracted' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Activar servicio contratado
            </Button>
          ) : null}
          {actions.showSuspend ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy != null}
              onClick={() => void run('suspend')}
            >
              {busy === 'suspend' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Suspender
            </Button>
          ) : null}
          {actions.showReactivate ? (
            <Button
              type="button"
              variant="secondary"
              disabled={busy != null}
              onClick={() => void run('reactivate')}
            >
              {busy === 'reactivate' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Reactivar
            </Button>
          ) : null}
          {actions.showCancel ? (
            <Button
              type="button"
              variant="destructive"
              disabled={busy != null}
              onClick={() => void run('cancel')}
            >
              {busy === 'cancel' ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Desactivar
            </Button>
          ) : null}
        </div>
      </div>

      {actions.showUpdateLimits ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Configuración y límites
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={busy != null}
            onClick={() =>
              void run('update_limits', {
                limit: Number(monthlyLimit) || 1000,
                consult: pharmacistConsult,
              })
            }
          >
            {busy === 'update_limits' ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : null}
            Guardar límites y consultas
          </Button>
        </div>
      ) : null}
    </div>
  );
}
