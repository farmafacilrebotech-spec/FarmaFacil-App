'use client';

import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import {
  IMPLANTATION_CONCEPTS,
  type ImplantationConcept,
  type ImplantationPaymentRow,
} from '@/lib/commercial/implantation-payments';
import { formatCentsEur } from '@/lib/tarifas';
import {
  listPharmacyImplantationPaymentsAction,
  recordPharmacyImplantationPaymentAction,
} from '@/app/(app)/farmacias/implantation-actions';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/**
 * Registro manual de implantaciones abonadas (sin pasarela).
 * La compensación se aplica al crear el presupuesto de la farmacia.
 */
export function ImplantationPaymentsPanel({
  pharmacyId,
  canManage,
}: {
  pharmacyId: string;
  canManage: boolean;
}) {
  const [payments, setPayments] = React.useState<ImplantationPaymentRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [concept, setConcept] = React.useState<ImplantationConcept>('app_setup');
  const [saving, setSaving] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const reload = React.useCallback(async () => {
    setLoading(true);
    const result = await listPharmacyImplantationPaymentsAction(pharmacyId);
    if (result.ok) setPayments(result.payments);
    else toast.error(result.error);
    setLoading(false);
  }, [pharmacyId]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  async function handleRecord() {
    if (!canManage || saving) return;
    setSaving(true);
    try {
      const result = await recordPharmacyImplantationPaymentAction({
        pharmacyId,
        concept,
        confirmed: true,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Implantación registrada.');
      await reload();
    } finally {
      setSaving(false);
    }
  }

  const def = IMPLANTATION_CONCEPTS[concept];

  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-soft">
      <header className="mb-3">
        <h2 className="text-sm font-semibold text-foreground">
          Implantaciones y pagos previos
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Implantación, fianza y personalización. Registrar un importe no emite
          factura.
        </p>
      </header>

      {canManage ? (
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <div className="min-w-[220px] flex-1 space-y-1">
            <label className="text-xs text-muted-foreground">Concepto</label>
            <Select
              value={concept}
              onValueChange={(v) => setConcept(v as ImplantationConcept)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(
                  Object.keys(IMPLANTATION_CONCEPTS) as ImplantationConcept[]
                ).map((key) => (
                  <SelectItem key={key} value={key}>
                    {IMPLANTATION_CONCEPTS[key].label} ·{' '}
                    {formatCentsEur(IMPLANTATION_CONCEPTS[key].defaultNetCents)}
                    {IMPLANTATION_CONCEPTS[key].taxBps > 0 ? ' + IVA' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            disabled={saving}
            onClick={() => setConfirmOpen(true)}
          >
            {saving ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Guardando…
              </>
            ) : (
              `Registrar (${formatCentsEur(def.defaultNetCents)} + IVA)`
            )}
          </Button>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay implantaciones registradas.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {payments.map((p) => {
            return (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {IMPLANTATION_CONCEPTS[p.concept]?.label ?? p.concept}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.paymentDate} · base {formatCentsEur(p.netCents)} · IVA{' '}
                    {formatCentsEur(p.taxCents)} · total {formatCentsEur(p.totalCents)}
                    {p.isSimulation ? ' · simulación' : ''}
                    {p.paymentStatus === 'void' ? ' · rectificado' : ''}
                  </p>
                </div>
                {p.appliedToQuoteId ? (
                  <p className="text-xs text-muted-foreground">
                    Aplicado a presupuesto
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Registrar este pago?</AlertDialogTitle>
            <AlertDialogDescription>
              {def.label}: base {formatCentsEur(def.defaultNetCents)}
              {def.taxBps > 0 ? ' más IVA' : ''}. No se emite factura.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleRecord()}>
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
