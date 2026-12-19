'use client';

import * as React from 'react';
import Image from 'next/image';
import {
  Download,
  Eye,
  FileText,
  Loader2,
  Mail,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import {
  downloadContractPdfAction,
  getContractSignerDefaultsAction,
  sendContractEmailAction,
  upsertContractDraftAction,
} from '@/app/(app)/contratos/actions';
import { writeContractSignerDraft } from '@/components/contracts/contract-preview-view';
import type { CommercialContractListItem } from '@/lib/contracts/types';
import { CONTRACT_TEMPLATE_LABELS } from '@/lib/contracts/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SuggestedField } from '@/components/pharmacies/suggested-field';

type AcceptedQuoteOption = {
  id: string;
  referenceCode: string | null;
  pharmacyName: string | null;
  planName: string | null;
  kioskCount: number;
  contactEmail: string | null;
};

export function ContractsWorkspace({
  contracts,
  contractsError,
  acceptedQuotes,
  emailReady,
  emailMissing,
  initialQuoteId,
  canManage,
}: {
  contracts: CommercialContractListItem[];
  contractsError?: string | null;
  acceptedQuotes: AcceptedQuoteOption[];
  emailReady: boolean;
  emailMissing: string[];
  initialQuoteId?: string | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [quoteId, setQuoteId] = React.useState(
    initialQuoteId ?? acceptedQuotes[0]?.id ?? ''
  );
  const [signerName, setSignerName] = React.useState('');
  const [signerNif, setSignerNif] = React.useState('');
  const [signerTitle, setSignerTitle] = React.useState('');
  const [suggestedSigner, setSuggestedSigner] = React.useState<{
    name: boolean;
    nif: boolean;
    title: boolean;
    sourceLabel: string;
  }>({ name: false, nif: false, title: false, sourceLabel: '' });
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false);

  React.useEffect(() => {
    if (initialQuoteId) setQuoteId(initialQuoteId);
  }, [initialQuoteId]);

  React.useEffect(() => {
    if (!quoteId) return;
    let cancelled = false;
    setSignerName('');
    setSignerNif('');
    setSignerTitle('');
    setSuggestedSigner({
      name: false,
      nif: false,
      title: false,
      sourceLabel: '',
    });
    void (async () => {
      const r = await getContractSignerDefaultsAction(quoteId);
      if (cancelled || !r.ok) return;
      const sourceLabel =
        r.source === 'billing_profile'
          ? 'Sugerido desde Facturación'
          : r.source === 'pharmacy_general'
            ? 'Sugerido desde General'
            : '';
      const hasName = Boolean(r.pharmacySignerName);
      const hasNif = Boolean(r.pharmacySignerNif);
      const hasTitle = Boolean(r.pharmacySignerTitle);
      if (hasName) setSignerName(r.pharmacySignerName);
      if (hasNif) setSignerNif(r.pharmacySignerNif);
      if (hasTitle) setSignerTitle(r.pharmacySignerTitle);
      setSuggestedSigner({
        name: hasName,
        nif: hasNif,
        title: hasTitle,
        sourceLabel,
      });
      if (r.source !== 'none' && (hasName || hasNif || hasTitle)) {
        toast.message(
          r.source === 'billing_profile'
            ? 'Firmante sugerido desde Facturación y cobros (editable).'
            : 'Datos sugeridos desde la ficha General (editable).'
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [quoteId]);

  const prepareInput = () => ({
    quoteId,
    pharmacySignerName: signerName,
    pharmacySignerNif: signerNif,
    pharmacySignerTitle: signerTitle,
  });

  function persistSignerAndOpenPreview() {
    if (!quoteId) return;
    writeContractSignerDraft({
      quoteId,
      pharmacySignerName: signerName,
      pharmacySignerNif: signerNif,
      pharmacySignerTitle: signerTitle,
    });
    router.push(`/contratos/vista?quoteId=${encodeURIComponent(quoteId)}`);
  }

  async function saveDraft() {
    if (!quoteId || lock.current || !canManage) return;
    lock.current = true;
    setBusy(true);
    try {
      writeContractSignerDraft({
        quoteId,
        pharmacySignerName: signerName,
        pharmacySignerNif: signerNif,
        pharmacySignerTitle: signerTitle,
      });
      const result = await upsertContractDraftAction(prepareInput());
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        'Borrador guardado. No firma ni activa el servicio. ReBoTech pendiente no impide guardar.'
      );
      router.refresh();
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  async function downloadPdf() {
    if (!quoteId || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await downloadContractPdfAction({
        ...prepareInput(),
        signable: false,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const bin = atob(result.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(
        result.isDraft
          ? 'PDF de borrador descargado (no firmable).'
          : 'PDF descargado.'
      );
      router.refresh();
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  async function sendEmail() {
    if (!quoteId || lock.current || !canManage) return;
    if (!emailReady) {
      toast.error(
        `Envío no disponible: falta ${emailMissing.join(', ') || 'configuración de email'}. No se marca como enviado.`
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const result = await sendContractEmailAction(prepareInput());
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const dry =
        typeof result.providerId === 'string' &&
        /^dry-run-/i.test(result.providerId);
      toast.success(
        dry
          ? 'Envío simulado [PRUEBA STAGING] (sin Resend).'
          : 'Email enviado (confirmado por el proveedor).'
      );
      router.refresh();
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <Image
            src="/images/logos/farmafacil-logo-512.png"
            alt="FarmaFácil"
            width={56}
            height={56}
            className="h-14 w-14 shrink-0 rounded-full object-contain"
          />
          <div>
            <h2 className="text-base font-semibold">
              Preparar desde presupuesto
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Completa los datos del firmante y abre la vista previa
              independiente del documento corporativo. Aceptar presupuesto no
              firma ni activa el servicio. ReBoTech pendiente: borradores sí;
              firma y emisión definitiva no.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Presupuesto aceptado</Label>
          <Select
            value={quoteId || undefined}
            onValueChange={(v) => setQuoteId(v)}
            disabled={!canManage || busy}
          >
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar presupuesto…" />
            </SelectTrigger>
            <SelectContent>
              {acceptedQuotes.map((q) => (
                <SelectItem key={q.id} value={q.id}>
                  {(q.referenceCode ?? q.id.slice(0, 8)) +
                    ' · ' +
                    (q.pharmacyName ?? 'Sin farmacia') +
                    (q.planName ? ` · ${q.planName}` : '')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {acceptedQuotes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay presupuestos aceptados, o la migración 069 aún no está
              aplicada.
            </p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <SuggestedField
            label="Representante farmacia"
            value={signerName}
            onChange={(v) => {
              setSignerName(v);
              setSuggestedSigner((s) => ({ ...s, name: false }));
            }}
            placeholder="Nombre y apellidos"
            disabled={busy}
            suggested={suggestedSigner.name}
            sourceLabel={suggestedSigner.sourceLabel}
          />
          <SuggestedField
            label="NIF representante"
            value={signerNif}
            onChange={(v) => {
              setSignerNif(v);
              setSuggestedSigner((s) => ({ ...s, nif: false }));
            }}
            placeholder="NIF/NIE"
            disabled={busy}
            suggested={suggestedSigner.nif}
            sourceLabel={suggestedSigner.sourceLabel}
          />
          <SuggestedField
            label="Cargo"
            value={signerTitle}
            onChange={(v) => {
              setSignerTitle(v);
              setSuggestedSigner((s) => ({ ...s, title: false }));
            }}
            placeholder="Titular / apoderado…"
            disabled={busy}
            suggested={suggestedSigner.title}
            sourceLabel={suggestedSigner.sourceLabel}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="gap-1.5"
            disabled={!quoteId || busy}
            onClick={persistSignerAndOpenPreview}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
            Vista previa independiente
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            disabled={!quoteId || busy || !canManage}
            onClick={() => void saveDraft()}
          >
            <Save className="h-4 w-4" />
            Guardar borrador
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            disabled={!quoteId || busy}
            onClick={() => void downloadPdf()}
          >
            <Download className="h-4 w-4" />
            PDF borrador
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="gap-1.5"
            disabled={!quoteId || busy || !canManage}
            onClick={() => void sendEmail()}
          >
            <Mail className="h-4 w-4" />
            {emailReady ? 'Enviar borrador' : 'Envío no disponible'}
          </Button>
        </div>

        {!emailReady ? (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-950 dark:text-amber-100">
            Email corporativo no configurado (
            {(emailMissing.length
              ? emailMissing
              : ['RESEND_API_KEY', 'EMAIL_FROM']
            ).join(', ')}
            ). No se simula el envío ni se marca como enviado.
          </p>
        ) : null}
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-base font-semibold">Historial documental</h2>
        {contractsError ? (
          <p className="text-sm text-destructive">{contractsError}</p>
        ) : null}
        {contracts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin borradores aún.</p>
        ) : (
          <ul className="space-y-2">
            {contracts.map((c) => (
              <li
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 px-3 py-2 text-sm"
              >
                <button
                  type="button"
                  className="text-left font-medium hover:underline"
                  onClick={() => {
                    setQuoteId(c.quoteId);
                    writeContractSignerDraft({
                      quoteId: c.quoteId,
                      pharmacySignerName: signerName,
                      pharmacySignerNif: signerNif,
                      pharmacySignerTitle: signerTitle,
                    });
                    router.push(
                      `/contratos/vista?quoteId=${encodeURIComponent(c.quoteId)}`
                    );
                  }}
                >
                  {c.quoteReference ?? c.quoteId.slice(0, 8)} ·{' '}
                  {CONTRACT_TEMPLATE_LABELS[c.templateKey]}
                </button>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{c.lifecycleStatus}</Badge>
                  {c.signedAt ? (
                    <Badge>Firmado</Badge>
                  ) : (
                    <Badge variant="secondary">Borrador / sin firmar</Badge>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {contracts.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <FileText className="h-3.5 w-3.5" />
            Los borradores guardados aparecerán aquí.
          </div>
        ) : null}
      </Card>
    </div>
  );
}
