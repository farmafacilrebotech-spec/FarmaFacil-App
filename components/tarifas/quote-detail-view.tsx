'use client';

import * as React from 'react';
import {
  CheckCircle2,
  Download,
  FileSignature,
  Copy,
  FilePen,
  Loader2,
  Mail,
  Printer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { CommercialQuoteListItem } from '@/lib/commercial/quote-types';
import {
  COMMERCIAL_QUOTE_STATUS_LABELS,
  QUOTE_EMAIL_SEND_STATUS_LABELS,
  type CommercialQuoteStatus,
} from '@/lib/commercial/quote-types';
import { canTransitionQuoteStatus } from '@/lib/commercial/quote-meta';
import { formatCentsEur } from '@/lib/tarifas';
import {
  downloadQuoteHtmlFile,
  openQuotePrintWindow,
} from '@/lib/commercial/quote-document';
import {
  acceptCommercialQuoteAction,
  getCommercialEmailSendReadiness,
  getCommercialQuoteHtmlAction,
  sendCommercialQuoteEmailAction,
  updateCommercialQuoteStatusAction,
} from '@/app/(app)/tarifas/quote-actions';
import { getOptionalQuoteAction } from '@/components/tarifas/quote-optional-actions';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const ALL_STATUSES: CommercialQuoteStatus[] = [
  'draft',
  'sent',
  'accepted',
  'rejected',
  'expired',
  'cancelled',
];

export function QuoteDetailView({
  quote,
  canManage,
  emailReady,
  emailMissing,
  emailDryRun = false,
}: {
  quote: CommercialQuoteListItem;
  canManage: boolean;
  emailReady: boolean;
  emailMissing: string[];
  /** Transporte staging: simula envío (PDF sí, Resend no). */
  emailDryRun?: boolean;
}) {
  const router = useRouter();
  const lock = React.useRef(false);
  const [busy, setBusy] = React.useState(false);
  const [sendOpen, setSendOpen] = React.useState(false);
  const [acceptOpen, setAcceptOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [previewHtml, setPreviewHtml] = React.useState<string | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  const missingLabel = (
    emailMissing.length ? emailMissing : ['RESEND_API_KEY', 'EMAIL_FROM']
  ).join(', ');
  const canAccept =
    canManage && canTransitionQuoteStatus(quote.status, 'accepted');

  React.useEffect(() => {
    let cancelled = false;
    setPreviewHtml(null);
    setPreviewError(null);
    getCommercialQuoteHtmlAction(quote.id)
      .then((result) => {
        if (cancelled) return;
        if (result.ok) setPreviewHtml(result.html);
        else setPreviewError(result.error);
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewError('No se ha podido generar la vista previa.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [quote.id, quote.updatedAt]);

  async function withLock(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  function downloadPdf() {
    return withLock(async () => {
      try {
        // Ruta API con tracing de Chromium (Server Actions no reciben /bin en Vercel).
        const res = await fetch(
          `/api/commercial/quote-pdf?quoteId=${encodeURIComponent(quote.id)}`,
          { method: 'GET', credentials: 'same-origin' }
        );
        if (!res.ok) {
          let message = 'No se ha podido generar el PDF.';
          try {
            const body = (await res.json()) as { error?: string };
            if (body?.error) message = body.error;
          } catch {
            /* ignore */
          }
          toast.error(message);
          return;
        }
        const blob = await res.blob();
        const disposition = res.headers.get('Content-Disposition') ?? '';
        const matched = /filename="([^"]+)"/i.exec(disposition);
        const filename =
          matched?.[1] ??
          `presupuesto-${(quote.referenceCode ?? quote.id.slice(0, 8)).replace(/[^\w.-]+/g, '_')}.pdf`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success('PDF corporativo descargado.', {
          description: filename,
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se ha podido generar el PDF.';
        const sessionLost =
          /failed to fetch|networkerror|load failed|cors/i.test(msg);
        toast.error(
          sessionLost
            ? 'No se ha podido descargar el PDF (sesión o origen).'
            : msg,
          {
            description: sessionLost
              ? 'Recarga la página e inicia sesión de nuevo.'
              : undefined,
          }
        );
      }
    });
  }

  function htmlAction(mode: 'download' | 'print') {
    return withLock(async () => {
      try {
        const result = await getCommercialQuoteHtmlAction(quote.id);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        if (mode === 'print') {
          openQuotePrintWindow(result.html);
        } else {
          downloadQuoteHtmlFile(result.html, result.filename);
          toast.success('HTML corporativo descargado.', {
            description: result.filename,
          });
        }
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'No se ha podido generar el documento.'
        );
      }
    });
  }

  function changeStatus(status: CommercialQuoteStatus) {
    if (!canManage) return;
    return withLock(async () => {
      const result = await updateCommercialQuoteStatusAction({
        quoteId: quote.id,
        status,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Estado → ${COMMERCIAL_QUOTE_STATUS_LABELS[status]}`);
      router.refresh();
    });
  }

  function confirmAccept() {
    if (!canManage) return;
    return withLock(async () => {
      const result = await acceptCommercialQuoteAction({
        quoteId: quote.id,
        confirmed: true,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Presupuesto aceptado.', {
        description: 'No se ha firmado contrato ni activado ningún servicio.',
      });
      setAcceptOpen(false);
      router.refresh();
    });
  }

  const isDraft = quote.status === 'draft';
  const isSent = quote.status === 'sent';
  const canCancelQuote =
    canManage && canTransitionQuoteStatus(quote.status, 'cancelled');
  const duplicateAction = getOptionalQuoteAction(
    'duplicateCommercialQuoteAction'
  );
  const deleteAction = getOptionalQuoteAction('deleteCommercialQuoteDraftAction');
  const editHref = `/tarifas?tab=simulador&editQuoteId=${encodeURIComponent(quote.id)}`;

  function duplicateQuote() {
    if (!canManage) return;
    if (!duplicateAction) {
      toast.error('Duplicar no está disponible todavía.', {
        description: 'Falta la acción del servidor. No se ha creado nada.',
      });
      return;
    }
    return withLock(async () => {
      const result = await duplicateAction({ quoteId: quote.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Presupuesto duplicado${result.referenceCode ? ` (${result.referenceCode})` : ''}.`,
        { description: 'Se ha creado como borrador editable.' }
      );
      if (result.quoteId) router.push(`/presupuestos/${result.quoteId}`);
      else router.refresh();
    });
  }

  function confirmCancelQuote() {
    if (!canCancelQuote) return;
    return withLock(async () => {
      const result = await updateCommercialQuoteStatusAction({
        quoteId: quote.id,
        status: 'cancelled',
        note: 'Anulado desde la ficha del presupuesto',
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Presupuesto anulado.', {
        description: 'No se ha tocado ningún servicio ni cobro.',
      });
      setCancelOpen(false);
      router.refresh();
    });
  }

  function confirmDeleteDraft() {
    if (!canManage || !isDraft) return;
    if (!deleteAction) {
      toast.error('Eliminar borrador no está disponible todavía.', {
        description: 'Falta la acción del servidor. No se ha borrado nada.',
      });
      return;
    }
    return withLock(async () => {
      const result = await deleteAction({ quoteId: quote.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Borrador eliminado.');
      setDeleteOpen(false);
      router.push('/presupuestos');
      router.refresh();
    });
  }

  function confirmSend() {
    if (!canManage) return;
    if (!emailReady) {
      toast.error('Envío por email no disponible', {
        description: `Falta configurar: ${missingLabel}. No se ha enviado ningún correo.`,
      });
      return;
    }
    return withLock(async () => {
      try {
        const readiness = await getCommercialEmailSendReadiness();
        if (!readiness.canSend) {
          toast.error('Envío por email no disponible', {
            description: `Falta configurar: ${readiness.missing.join(', ')}. No se ha enviado ningún correo.`,
          });
          setSendOpen(false);
          return;
        }
        const result = await sendCommercialQuoteEmailAction({
          quoteId: quote.id,
          confirmed: true,
        });
        if (!result.ok) {
          toast.error(result.error, {
            description: 'No se ha enviado ningún correo.',
          });
          return;
        }
        if (result.emailStatus === 'simulated' || result.dryRun) {
          toast.message(`Simulación de envío a ${result.to}`, {
            description:
              'PDF generado con plantilla corporativa. No se ha enviado ningún correo real. El estado del presupuesto no cambia.',
          });
          setSendOpen(false);
          router.refresh();
          return;
        }
        if (result.emailStatus !== 'sent') {
          toast.error('El presupuesto no se ha enviado.', {
            description: 'Revisa la configuración de email del servidor.',
          });
          return;
        }
        toast.success(`Presupuesto enviado a ${result.to}`);
        setSendOpen(false);
        router.refresh();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se ha podido enviar el email.';
        toast.error(msg, { description: 'No se ha enviado ningún correo.' });
      }
    });
  }

  const snap = quote.snapshot;

  return (
    <div className="space-y-6">
      <Card className="space-y-4 p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">
              {quote.pharmacyName || quote.prospectName || '—'}
            </h2>
            <p className="text-sm text-muted-foreground">
              Referencia:{' '}
              <span className="font-medium text-foreground">
                {quote.referenceCode ?? quote.id.slice(0, 8)}
              </span>
            </p>
            {quote.contactName || quote.contactEmail ? (
              <p className="text-sm text-muted-foreground">
                {[quote.contactName, quote.contactEmail]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Vigencia:{' '}
              {quote.validUntil ? formatDate(quote.validUntil) : '—'}
              {' · '}
              Plan: {snap?.planName || quote.commercialSkuKey.replace(/_/g, ' ')}
              {' · '}
              {quote.billingInterval === 'monthly' ? 'Mensual' : 'Anual'}
            </p>
          </div>
          <Badge variant="secondary">
            {COMMERCIAL_QUOTE_STATUS_LABELS[quote.status]}
          </Badge>
        </div>

        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <Row
            label="Pago inicial neto"
            value={formatCentsEur(quote.oneTimeNetCents)}
          />
          <Row
            label="Cuota recurrente neta"
            value={formatCentsEur(quote.recurringNetCents)}
          />
          <Row
            label="Año 1 neto"
            value={formatCentsEur(quote.firstYearNetCents)}
          />
          <Row
            label="Año 1 con IVA"
            value={formatCentsEur(quote.firstYearGrossCents)}
          />
          <Row
            label="Alta aplicación"
            value={snap ? formatCentsEur(snap.appSignupFeeCents) : '—'}
          />
          <Row
            label="Personalización kiosko"
            value={snap ? formatCentsEur(snap.hardwareCents) : '—'}
          />
          <Row
            label="Instalación presencial"
            value={
              snap?.onsiteInstallIncluded
                ? 'Incluida (sin importe)'
                : 'No incluida'
            }
          />
          <Row label="Kioskos" value={String(quote.kioskCount)} />
        </dl>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={busy}
            onClick={() => void downloadPdf()}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Descargar PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={busy}
            onClick={() => void htmlAction('print')}
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={busy}
            onClick={() => void htmlAction('download')}
          >
            <Download className="h-4 w-4" />
            Descargar HTML
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={busy || !canManage || !quote.contactEmail}
            title={
              emailReady
                ? 'Enviar presupuesto al email de contacto'
                : `Envío no disponible. Falta: ${missingLabel}`
            }
            onClick={() => {
              if (!emailReady) {
                toast.error('Envío por email no disponible', {
                  description: `Falta configurar: ${missingLabel}. La descarga del presupuesto sí está disponible. No se ha enviado ningún correo.`,
                });
              }
              setSendOpen(true);
            }}
          >
            <Mail className="h-4 w-4" />
            {emailReady ? 'Enviar por email' : 'Enviar por email (no disponible)'}
          </Button>
          {canAccept ? (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={busy}
              onClick={() => setAcceptOpen(true)}
            >
              <CheckCircle2 className="h-4 w-4" />
              Aceptar presupuesto
            </Button>
          ) : null}
          {canManage && isDraft ? (
            <Button
              asChild
              size="sm"
              className="gap-1.5 bg-teal-600 text-white hover:bg-teal-700"
            >
              <Link href={editHref}>
                <FilePen className="h-4 w-4" />
                Editar presupuesto
              </Link>
            </Button>
          ) : null}
          {canManage && isSent ? (
            <Button
              asChild
              size="sm"
              className="gap-1.5 bg-teal-600 text-white hover:bg-teal-700"
            >
              <Link href={editHref}>
                <FilePen className="h-4 w-4" />
                Crear revisión
              </Link>
            </Button>
          ) : null}
          {canManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy || !duplicateAction}
              title={
                duplicateAction
                  ? 'Crear un borrador nuevo con los mismos datos'
                  : 'Acción de servidor no disponible todavía'
              }
              onClick={() => void duplicateQuote()}
            >
              <Copy className="h-4 w-4" />
              Duplicar
            </Button>
          ) : null}
          {canCancelQuote ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy}
              onClick={() => setCancelOpen(true)}
            >
              <XCircle className="h-4 w-4" />
              Anular presupuesto
            </Button>
          ) : null}
          {canManage && isDraft ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-destructive hover:text-destructive"
              disabled={busy || !deleteAction}
              title={
                deleteAction
                  ? 'Eliminar este borrador'
                  : 'Acción de servidor no disponible todavía'
              }
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Eliminar borrador
            </Button>
          ) : null}
          {quote.status === 'accepted' ? (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={() =>
                router.push(
                  `/contratos?quoteId=${encodeURIComponent(quote.id)}`
                )
              }
            >
              <FileSignature className="h-4 w-4" />
              Preparar contrato
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Cambiar estado</span>
          <Select
            disabled={!canManage || busy}
            onValueChange={(v) => void changeStatus(v as CommercialQuoteStatus)}
          >
            <SelectTrigger className="h-8 w-[180px]">
              <SelectValue placeholder="Seleccionar…" />
            </SelectTrigger>
            <SelectContent>
              {ALL_STATUSES.map((s) => (
                <SelectItem
                  key={s}
                  value={s}
                  disabled={!canTransitionQuoteStatus(quote.status, s)}
                >
                  {COMMERCIAL_QUOTE_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card className="space-y-3 p-5 shadow-soft">
        <h3 className="text-sm font-semibold text-foreground">
          Vista previa del documento
        </h3>
        {previewError ? (
          <p className="text-sm text-destructive">{previewError}</p>
        ) : previewHtml === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Generando vista previa…
          </div>
        ) : (
          <iframe
            title={`Presupuesto ${quote.referenceCode ?? quote.id.slice(0, 8)}`}
            srcDoc={previewHtml}
            sandbox=""
            className="h-[900px] w-full rounded-md border border-border bg-white"
          />
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-2 p-5 shadow-soft">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Historial
          </h4>
          {quote.history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin eventos.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {quote.history
                .slice()
                .reverse()
                .map((h, i) => (
                  <li
                    key={`${h.at}-${i}`}
                    className="rounded-md border border-border/70 px-3 py-2"
                  >
                    <span className="font-medium">
                      {h.from
                        ? `${COMMERCIAL_QUOTE_STATUS_LABELS[h.from]} → `
                        : ''}
                      {COMMERCIAL_QUOTE_STATUS_LABELS[h.to]}
                    </span>
                    <span className="text-muted-foreground">
                      {' '}
                      · {formatDateTime(h.at)}
                    </span>
                    {h.note ? (
                      <div className="text-xs text-muted-foreground">
                        {h.note}
                      </div>
                    ) : null}
                  </li>
                ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-2 p-5 shadow-soft">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Envíos de email
          </h4>
          {quote.emailSends.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin envíos.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {quote.emailSends
                .slice()
                .reverse()
                .map((e, i) => {
                  const label =
                    QUOTE_EMAIL_SEND_STATUS_LABELS[
                      e.status as keyof typeof QUOTE_EMAIL_SEND_STATUS_LABELS
                    ] ?? e.status;
                  const isSim = e.status === 'simulated' || e.dryRun === true;
                  const isFail =
                    e.status === 'failed' || e.status === 'not_configured';
                  return (
                    <li
                      key={`${e.at}-${i}`}
                      className="rounded-md border border-border/70 px-3 py-2"
                    >
                      <span className="font-medium">{e.to}</span>
                      <span className="text-muted-foreground">
                        {' '}
                        · {label} · {formatDateTime(e.at)}
                      </span>
                      {e.error ? (
                        <div
                          className={
                            isFail
                              ? 'text-xs text-destructive'
                              : isSim
                                ? 'text-xs text-amber-800 dark:text-amber-200'
                                : 'text-xs text-muted-foreground'
                          }
                        >
                          {e.error}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
            </ul>
          )}
        </Card>
      </div>

      <Dialog open={acceptOpen} onOpenChange={setAcceptOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aceptar presupuesto</DialogTitle>
            <DialogDescription>
              Se registrará la aceptación comercial con los importes guardados.
              No firma ningún contrato ni activa servicios.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setAcceptOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy || !canManage}
              onClick={() => void confirmAccept()}
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Registrando…
                </>
              ) : (
                'Confirmar aceptación'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Anular presupuesto</DialogTitle>
            <DialogDescription>
              El presupuesto pasará a «Anulado» y quedará en el historial. No
              se borra ni afecta a servicios, contratos o cobros.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setCancelOpen(false)}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || !canCancelQuote}
              onClick={() => void confirmCancelQuote()}
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Anulando…
                </>
              ) : (
                'Confirmar anulación'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar borrador</DialogTitle>
            <DialogDescription>
              Se eliminará definitivamente este borrador (
              {quote.referenceCode ?? quote.id.slice(0, 8)}). Solo se pueden
              eliminar borradores; los enviados se anulan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDeleteOpen(false)}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy || !canManage || !isDraft || !deleteAction}
              onClick={() => void confirmDeleteDraft()}
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Eliminando…
                </>
              ) : (
                'Eliminar borrador'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={sendOpen} onOpenChange={setSendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {!emailReady
                ? 'Envío por email no disponible'
                : emailDryRun
                  ? 'Simular envío por email'
                  : 'Confirmar envío por email'}
            </DialogTitle>
            <DialogDescription>
              {!emailReady
                ? 'No se puede enviar todavía: faltan variables de entorno en el servidor. No se ha enviado ni se enviará ningún correo hasta configurarlas.'
                : emailDryRun
                  ? 'Modo simulación activo: se generará el PDF corporativo y se registrará el intento, pero no se llamará a Resend ni cambiará el estado a Enviado.'
                  : 'Se enviará el presupuesto a la dirección de contacto guardada. Solo se usará el remitente configurado en el servidor (EMAIL_FROM).'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <p>
              Destinatario: <strong>{quote.contactEmail ?? '—'}</strong>
            </p>
            {!emailReady ? (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-900 dark:text-amber-100">
                Falta configurar: <strong>{missingLabel}</strong>. Puedes
                descargar el presupuesto mientras tanto.
              </p>
            ) : (
              <p className="text-muted-foreground">
                Tras confirmar, se registrará la fecha, el destinatario y el
                estado del envío. No se mostrará éxito si el envío falla.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setSendOpen(false)}
            >
              {emailReady ? 'Cancelar' : 'Cerrar'}
            </Button>
            <Button
              type="button"
              disabled={busy || !emailReady || !canManage}
              onClick={() => void confirmSend()}
            >
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Enviando…
                </>
              ) : emailReady ? (
                emailDryRun ? 'Confirmar simulación' : 'Confirmar y enviar'
              ) : (
                'Envío no disponible'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 rounded-md border border-border/60 px-3 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums font-medium text-foreground">{value}</dd>
    </div>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-ES');
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES');
}
