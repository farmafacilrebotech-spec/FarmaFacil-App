'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';

import type { ReadinessCheck } from '@/lib/commercial/pilots-queries';
import {
  presentTrialReadiness,
  type PresentedReadinessCheck,
  type ReadinessSeverity,
} from '@/lib/commercial/readiness-presentation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

function SeverityIcon({ severity }: { severity: ReadinessSeverity }) {
  if (severity === 'ok') {
    return <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />;
  }
  if (severity === 'recommendation') {
    return <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />;
  }
  if (severity === 'na') {
    return <CircleDashed className="h-5 w-5 shrink-0 text-muted-foreground" />;
  }
  return <XCircle className="h-5 w-5 shrink-0 text-red-600" />;
}

function CheckCard({ item }: { item: PresentedReadinessCheck }) {
  return (
    <li
      className={cn(
        'rounded-lg border px-3 py-3',
        item.severity === 'blocking' && item.pending && 'border-red-200 bg-red-50/60',
        item.severity === 'recommendation' &&
          item.pending &&
          'border-amber-200 bg-amber-50/60',
        item.severity === 'ok' && 'border-emerald-200/80 bg-emerald-50/40',
        item.severity === 'na' && 'border-border bg-muted/20'
      )}
    >
      <div className="flex gap-3">
        <SeverityIcon severity={item.severity} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm font-semibold text-foreground">{item.title}</p>
          <p className="text-sm leading-relaxed text-foreground/90">
            {item.explanation}
          </p>
          {item.pending ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {item.whyNeeded}
            </p>
          ) : null}
          {item.fixHref && item.fixLabel ? (
            <Button asChild size="sm" variant="outline" className="mt-1 h-8">
              <Link href={item.fixHref}>{item.fixLabel}</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function PilotReadinessDialog({
  open,
  onOpenChange,
  pharmacyId,
  pharmacyName,
  loading,
  ready,
  checks,
  trialPlanSku,
  catalogMode,
  onRecheck,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pharmacyId: string | null;
  pharmacyName: string | null;
  loading: boolean;
  ready: boolean | null;
  checks: ReadinessCheck[];
  trialPlanSku?: string | null;
  catalogMode?: string | null;
  onRecheck: () => void;
}) {
  const presentation = React.useMemo(() => {
    if (!pharmacyId || ready == null) return null;
    return presentTrialReadiness({
      pharmacyId,
      ready,
      checks,
      trialPlanSku,
      catalogMode,
    });
  }, [pharmacyId, ready, checks, trialPlanSku, catalogMode]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Comprobar preparación del piloto</DialogTitle>
          <DialogDescription>
            Revisa qué falta antes de activar. El contador de 15 días no arranca
            hasta que pulses «Activar».
          </DialogDescription>
        </DialogHeader>

        {loading || !presentation ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Consultando requisitos…
          </p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-card px-4 py-3">
              <p className="text-sm text-muted-foreground">Farmacia</p>
              <p className="text-base font-semibold text-foreground">
                {pharmacyName || '—'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {presentation.planLabel ? (
                  <Badge variant="secondary">
                    Plan: {presentation.planLabel}
                  </Badge>
                ) : (
                  <Badge variant="outline">Sin plan de prueba</Badge>
                )}
                {presentation.catalogModeLabel ? (
                  <Badge variant="outline">{presentation.catalogModeLabel}</Badge>
                ) : null}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-foreground">
                  {presentation.completed} de {presentation.totalApplicable}{' '}
                  requisitos listos
                </span>
                <Badge
                  variant={presentation.ready ? 'default' : 'secondary'}
                  className={cn(
                    presentation.ready && 'bg-emerald-600 hover:bg-emerald-600'
                  )}
                >
                  {presentation.ready
                    ? 'Listo para activar'
                    : 'Aún no se puede activar'}
                </Badge>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuenow={presentation.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Progreso de preparación"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    presentation.ready ? 'bg-emerald-600' : 'bg-primary'
                  )}
                  style={{ width: `${presentation.progressPercent}%` }}
                />
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {presentation.activationMessage}
              </p>
            </div>

            <ul className="space-y-2">
              {presentation.checks.map((c) => (
                <CheckCard key={c.key} item={c} />
              ))}
            </ul>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={loading || !pharmacyId}
            onClick={() => onRecheck()}
            className="gap-1.5"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Volver a comprobar
          </Button>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
