'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  CircleAlert,
  Loader2,
  MessageSquarePlus,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';

import { savePharmacyAssistantSettingsAction } from '@/app/f/[pharmacyId]/asistente/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { AssistantCommercialUiState } from '@/lib/kiosk/assistant/entitlement-status';
import type {
  AssistantFaqItem,
  PharmacyAssistantSettings,
} from '@/lib/kiosk/assistant/settings';
import type { PharmacyPublicContext } from '@/lib/assistant/pharmacy-public-context';
import { formatPharmacyAddress } from '@/lib/assistant/pharmacy-public-context';
import type { AutoFaqId } from '@/lib/assistant/auto-faqs';
import { tenantHref } from '@/lib/pharmacies/tenant-nav';

type AutoFaqPreview = {
  id: AutoFaqId;
  question: string;
  answer: string;
  actions?: Array<{ id: string; label: string; kind: string }>;
};

function FieldStatus({
  available,
  label,
  href,
  hrefLabel,
}: {
  available: boolean;
  label: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {available ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
      ) : (
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      )}
      <div>
        <p className="text-foreground">
          <span className="font-medium">{label}</span>
          {available ? ' — disponible' : ' — falta completar'}
        </p>
        {!available && href ? (
          <Link
            href={href}
            className="text-xs font-medium text-primary hover:underline"
          >
            {hrefLabel ?? 'Completar'}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

export function PharmacyAssistantSettingsPanel({
  pharmacyId,
  uiState,
  moduleUsable,
  settings,
  requestCount,
  monthlyLimit,
  canEdit,
  publicContext,
  autoFaqs,
  channels,
}: {
  pharmacyId: string;
  uiState: AssistantCommercialUiState;
  moduleUsable: boolean;
  settings: PharmacyAssistantSettings;
  requestCount: number;
  monthlyLimit: number | null;
  canEdit: boolean;
  publicContext: PharmacyPublicContext | null;
  autoFaqs: AutoFaqPreview[];
  channels: { kiosk: boolean; customerPortal: boolean };
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [assistantName, setAssistantName] = React.useState(
    settings.assistantName
  );
  const [welcomeMessage, setWelcomeMessage] = React.useState(
    settings.welcomeMessage
  );
  const [customInstructions, setCustomInstructions] = React.useState(
    settings.customInstructions
  );
  const [servicesInfo, setServicesInfo] = React.useState(settings.servicesInfo);
  const [faqs, setFaqs] = React.useState<AssistantFaqItem[]>(
    settings.faqs.length ? settings.faqs : []
  );

  const statusCopy =
    uiState === 'demo_active'
      ? 'Modo demostración activo. El contenido personalizado se prepara aquí; en demo el cliente ve orientación genérica.'
      : uiState === 'contracted_active'
        ? 'Servicio contratado. Los cambios se aplican al asistente del kiosko y del área cliente.'
        : 'El asistente virtual no está contratado. Contacta con FarmaFácil para activarlo.';

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    const result = await savePharmacyAssistantSettingsAction({
      pharmacyId,
      assistantName,
      welcomeMessage,
      customInstructions,
      faqs,
      servicesInfo,
      hoursInfo: '',
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.message);
    router.refresh();
  }

  const address = publicContext ? formatPharmacyAddress(publicContext) : null;
  const cfgHref = tenantHref(pharmacyId, 'configuracion');
  const catalogHref = tenantHref(pharmacyId, 'catalogo');

  return (
    <div className="space-y-6">
      {/* 1. Estado y canales */}
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="text-base font-semibold text-foreground">
          Estado del asistente
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{statusCopy}</p>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <li>
            Canal kiosko:{' '}
            <span className="font-medium text-foreground">
              {channels.kiosk ? 'Habilitado' : 'No disponible'}
            </span>
          </li>
          <li>
            Canal área cliente (móvil / web):{' '}
            <span className="font-medium text-foreground">
              {channels.customerPortal ? 'Habilitado' : 'No disponible'}
            </span>
          </li>
          <li>
            Consultas al farmacéutico:{' '}
            <span className="font-medium text-foreground">
              {settings.pharmacistConsultEnabled
                ? 'Activadas'
                : 'Solo mostrador'}
            </span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              FarmaFácil gestiona este permiso comercial.
            </span>
          </li>
        </ul>
        {!moduleUsable ? (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-400">
            Sin servicio activo el asistente no atiende a clientes. Puedes
            preparar la configuración igualmente.
          </p>
        ) : null}
      </section>

      {/* 2. Uso del mes */}
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="text-base font-semibold text-foreground">
          Consultas este mes
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Cupo compartido entre kiosko y área cliente.
        </p>
        <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
          {requestCount}
          {monthlyLimit != null ? (
            <span className="text-base font-medium text-muted-foreground">
              {' '}
              / {monthlyLimit}
            </span>
          ) : null}
        </p>
      </section>

      <form onSubmit={onSave} className="space-y-6">
        {/* 3. Personalización */}
        <section className="space-y-4 rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold text-foreground">
            Personalización
          </h2>
          <fieldset disabled={!canEdit || busy} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="asst-name">Nombre del asistente</Label>
              <Input
                id="asst-name"
                value={assistantName}
                onChange={(e) => setAssistantName(e.target.value)}
                maxLength={80}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asst-welcome">Mensaje de bienvenida</Label>
              <Textarea
                id="asst-welcome"
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                rows={3}
                maxLength={800}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asst-instructions">
                Instrucciones personalizadas
              </Label>
              <Textarea
                id="asst-instructions"
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="Tono, barrio, avisos… Nunca anulan las reglas sanitarias de FarmaFácil."
              />
            </div>
          </fieldset>
        </section>

        {/* 4. Información sincronizada */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold text-foreground">
            Información sincronizada automáticamente
          </h2>
          <p className="text-sm text-muted-foreground">
            El asistente usa estos datos públicos de la ficha de la farmacia. No
            se duplican aquí. Los datos identificativos los gestiona FarmaFácil
            (SuperAdmin).
          </p>
          <ul className="space-y-2">
            <FieldStatus
              available={publicContext?.fields.displayName === 'available'}
              label={`Nombre comercial: ${publicContext?.displayName ?? '—'}`}
            />
            <FieldStatus
              available={publicContext?.fields.address === 'available'}
              label={`Dirección: ${address ?? '—'}`}
            />
            <FieldStatus
              available={publicContext?.fields.phone === 'available'}
              label={`Teléfono / WhatsApp: ${
                [publicContext?.phone, publicContext?.whatsapp]
                  .filter(Boolean)
                  .join(' · ') || '—'
              }`}
              href={
                publicContext?.fields.phone === 'available' ? undefined : cfgHref
              }
              hrefLabel="Completar en Configuración"
            />
            <FieldStatus
              available={publicContext?.fields.email === 'available'}
              label={`Correo público: ${publicContext?.email ?? '—'}`}
              href={
                publicContext?.fields.email === 'available' ? undefined : cfgHref
              }
              hrefLabel="Completar en Configuración"
            />
            <FieldStatus
              available={publicContext?.fields.schedule === 'available'}
              label={`Horario: ${publicContext?.schedule ?? '—'}`}
              href={
                publicContext?.fields.schedule === 'available'
                  ? undefined
                  : cfgHref
              }
              hrefLabel="Completar horario en Configuración"
            />
            <FieldStatus
              available={publicContext?.fields.address === 'available'}
              label={`Dirección completa: ${address ?? '— (localidad sola no basta)'}`}
            />
            <FieldStatus
              available={publicContext?.fields.catalog === 'available'}
              label={`Catálogo: modo ${
                publicContext?.catalogMode === 'own' ? 'propio' : 'genérico'
              }`}
              href={catalogHref}
              hrefLabel="Ir al catálogo"
            />
            <FieldStatus
              available={false}
              label="Promociones: sin información en FarmaFácil (módulo no disponible)"
            />
            <FieldStatus
              available={publicContext?.fields.pharmacistConsult === 'available'}
              label="Consultas al farmacéutico (canal digital)"
            />
          </ul>

          <div className="space-y-1.5 border-t border-border pt-4">
            <Label htmlFor="asst-services">
              Servicios publicados (texto para el asistente)
            </Label>
            <p className="text-xs text-muted-foreground">
              No existe aún un listado general de servicios fuera del asistente.
              Este texto es la fuente pública de servicios.
            </p>
            <Textarea
              id="asst-services"
              value={servicesInfo}
              disabled={!canEdit || busy}
              onChange={(e) => setServicesInfo(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="Ej.: toma de tensión, sistemas personalizados de dosificación…"
            />
          </div>
        </section>

        {/* 5. FAQs automáticas */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="text-base font-semibold text-foreground">
            Preguntas frecuentes automáticas
          </h2>
          <p className="text-sm text-muted-foreground">
            Se responden con los datos públicos vigentes. No se pueden eliminar
            ni sobrescribir. Cuando es posible, no consumen IA.
          </p>
          <ul className="space-y-3">
            {autoFaqs.map((faq) => (
              <li
                key={faq.id}
                className="rounded-lg border border-border/70 bg-muted/20 p-3"
              >
                <p className="text-sm font-medium text-foreground">
                  {faq.question}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{faq.answer}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* 6. FAQs personalizadas */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Preguntas frecuentes personalizadas
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Añade, edita o elimina preguntas propias. No deben contradecir
                las automáticas ni los datos públicos.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!canEdit || busy || faqs.length >= 20}
              onClick={() =>
                setFaqs((prev) => [...prev, { question: '', answer: '' }])
              }
            >
              <Plus className="mr-1 h-4 w-4" />
              Añadir
            </Button>
          </div>
          {faqs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Todavía no hay FAQs personalizadas.
            </p>
          ) : null}
          <fieldset disabled={!canEdit || busy} className="space-y-3">
            {faqs.map((faq, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-lg border border-border/80 p-3"
              >
                <Input
                  placeholder="Pregunta"
                  value={faq.question}
                  onChange={(e) =>
                    setFaqs((prev) =>
                      prev.map((f, i) =>
                        i === idx ? { ...f, question: e.target.value } : f
                      )
                    )
                  }
                  maxLength={200}
                />
                <Textarea
                  placeholder="Respuesta"
                  value={faq.answer}
                  onChange={(e) =>
                    setFaqs((prev) =>
                      prev.map((f, i) =>
                        i === idx ? { ...f, answer: e.target.value } : f
                      )
                    )
                  }
                  rows={2}
                  maxLength={800}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  onClick={() =>
                    setFaqs((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <Trash2 className="mr-1 h-4 w-4" />
                  Eliminar
                </Button>
              </div>
            ))}
          </fieldset>
        </section>

        {/* 7. Guardar */}
        <div className="rounded-xl border border-border bg-card p-4">
          {canEdit ? (
            <Button type="submit" disabled={busy}>
              {busy ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Guardar configuración
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              No tienes permiso para editar la configuración del asistente.
            </p>
          )}
        </div>
      </form>

      <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4">
        <div className="flex items-start gap-3">
          <MessageSquarePlus className="mt-0.5 h-5 w-5 text-muted-foreground" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Bandeja de consultas
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {settings.pharmacistConsultEnabled
                ? 'Mensajes de clientes desde kiosko o área cliente.'
                : 'La bandeja existe, pero el canal digital está desactivado. FarmaFácil gestiona la activación.'}
            </p>
            <Link
              href={tenantHref(pharmacyId, 'asistente/consultas')}
              className="mt-2 inline-flex text-sm font-medium text-primary hover:underline"
            >
              Ir a la bandeja de consultas
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
