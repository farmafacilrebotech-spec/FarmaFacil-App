'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Download,
  History,
  Loader2,
  Mail,
  Printer,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import {
  downloadContractPdfAction,
  previewContractAction,
  sendContractEmailAction,
  upsertContractDraftAction,
} from '@/app/(app)/contratos/actions';
import {
  buildContractDocumentHtml,
  openContractPrintWindow,
} from '@/lib/contracts/contract-document';
import type { ContractPreviewModel } from '@/lib/contracts/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

const SIGNER_STORAGE_KEY = 'ff.contract.signer.v1';

export type ContractSignerDraft = {
  quoteId: string;
  pharmacySignerName: string;
  pharmacySignerNif: string;
  pharmacySignerTitle: string;
};

export function readContractSignerDraft(
  quoteId: string
): ContractSignerDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SIGNER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ContractSignerDraft;
    if (parsed.quoteId !== quoteId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeContractSignerDraft(draft: ContractSignerDraft): void {
  sessionStorage.setItem(SIGNER_STORAGE_KEY, JSON.stringify(draft));
}

export function ContractPreviewView({
  quoteId,
  canManage,
  emailReady,
  emailMissing,
  backHref = '/contratos',
}: {
  quoteId: string;
  canManage: boolean;
  emailReady: boolean;
  emailMissing: string[];
  backHref?: string;
}) {
  const router = useRouter();
  const [preview, setPreview] = React.useState<ContractPreviewModel | null>(
    null
  );
  const [html, setHtml] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const lock = React.useRef(false);

  const prepareInput = React.useCallback(() => {
    const draft = readContractSignerDraft(quoteId);
    return {
      quoteId,
      pharmacySignerName: draft?.pharmacySignerName ?? '',
      pharmacySignerNif: draft?.pharmacySignerNif ?? '',
      pharmacySignerTitle: draft?.pharmacySignerTitle ?? '',
    };
  }, [quoteId]);

  React.useEffect(() => {
    let cancelled = false;
    setError(null);
    setPreview(null);
    setHtml(null);
    setBusy(true);
    previewContractAction(prepareInput())
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setPreview(result.preview);
        setHtml(buildContractDocumentHtml(result.preview));
      })
      .catch(() => {
        if (!cancelled) setError('No se ha podido generar la vista previa.');
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [prepareInput]);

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

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Volver al expediente
        </Link>
        {preview ? (
          <div className="flex flex-wrap gap-2">
            {preview.isDraft ? (
              <Badge variant="secondary">BORRADOR</Badge>
            ) : null}
            <Badge variant="outline">{preview.masterTemplateVersion}</Badge>
            <Badge
              variant={preview.readyForSignature ? 'default' : 'outline'}
            >
              {preview.readyForSignature
                ? 'Listo para firmar'
                : 'Firma bloqueada'}
            </Badge>
          </div>
        ) : null}
      </div>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            disabled={!html || busy}
            onClick={() => {
              if (!html) return;
              try {
                openContractPrintWindow(html);
              } catch (err) {
                toast.error(
                  err instanceof Error ? err.message : 'No se pudo imprimir.'
                );
              }
            }}
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            disabled={!quoteId || busy}
            onClick={() =>
              void withLock(async () => {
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
                toast.success('PDF de borrador descargado (no firmable).');
              })
            }
          >
            <Download className="h-4 w-4" />
            Descargar PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-1.5"
            disabled={!quoteId || busy || !canManage}
            onClick={() =>
              void withLock(async () => {
                const result = await upsertContractDraftAction(prepareInput());
                if (!result.ok) {
                  toast.error(result.error);
                  return;
                }
                toast.success(
                  'Borrador guardado. No firma ni activa el servicio.'
                );
                router.refresh();
              })
            }
          >
            <Save className="h-4 w-4" />
            Guardar borrador
          </Button>
          <Button
            type="button"
            className="gap-1.5"
            disabled={!quoteId || busy || !canManage || !emailReady}
            onClick={() =>
              void withLock(async () => {
                if (!emailReady) {
                  toast.error(
                    `Envío no disponible: falta ${emailMissing.join(', ') || 'configuración'}.`
                  );
                  return;
                }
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
                    : 'Email enviado.'
                );
                router.refresh();
              })
            }
          >
            <Mail className="h-4 w-4" />
            Enviar borrador
          </Button>
          <Button type="button" variant="ghost" className="gap-1.5" asChild>
            <Link href={backHref}>
              <History className="h-4 w-4" />
              Historial documental
            </Link>
          </Button>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        {busy && !html ? (
          <div className="flex min-h-[420px] items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Generando documento corporativo…
          </div>
        ) : html ? (
          <iframe
            title="Vista previa del contrato"
            srcDoc={html}
            className="h-[900px] w-full rounded-lg border border-border bg-white"
          />
        ) : null}
      </Card>
    </div>
  );
}
