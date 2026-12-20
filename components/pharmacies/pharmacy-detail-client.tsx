'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  LayoutDashboard,
  FileText,
  QrCode,
  Palette,
  Users,
  User,
  Pill,
  ShoppingCart,
  Activity,
  MonitorSmartphone,
  Bot,
  Globe,
  Mail,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  Pencil,
  CheckCircle2,
  Loader2,
  BadgeEuro,
  Briefcase,
} from 'lucide-react';

import type {
  PharmacyDetail,
  PlanSummary,
  PharmacyMember,
  PharmacyRoleOption,
} from '@/lib/pharmacies/types';
import {
  PHARMACY_STATUS_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_SECONDARY_COLOR,
} from '@/lib/pharmacies/labels';
import { pharmacyPlanDisplayLabel } from '@/lib/commercial/commercial-ui-labels';
import {
  updatePharmacyGeneralAction,
  updatePharmacyPersonalizationAction,
} from '@/app/(app)/farmacias/actions';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  StatusBadge,
  toneForPharmacyStatus,
} from '@/components/shared/status-badge';
import { PharmacyLogo } from '@/components/brand';
import { PharmacyLogoManager } from '@/components/pharmacies/pharmacy-logo-manager';
import { ChangePlanDialog } from '@/components/pharmacies/change-plan-dialog';
import { PharmacySubscriptionPanel } from '@/components/pharmacies/pharmacy-subscription-panel';
import { ImplantationPaymentsPanel } from '@/components/pharmacies/implantation-payments-panel';
import { LaunchPromoPharmacyBlock } from '@/components/pharmacies/launch-promo-2027-panel';
import type {
  LaunchSeatDetail,
  LaunchSeatEvent,
  LaunchSeatsSummary,
} from '@/lib/pharmacies/launch-seats';
import { PharmacyUsersPanel } from '@/components/pharmacies/pharmacy-users-panel';
import { CommercialPlanCoherencePanel } from '@/components/pharmacies/commercial-plan-coherence-panel';
import type { CommercialQuoteListItem } from '@/lib/commercial/quote-types';
import { CatalogoTab } from '@/components/pharmacies/tabs/catalogo-tab';
import { QrTab } from '@/components/pharmacies/tabs/qr-tab';
import { resolvePharmacyDisplayName } from '@/lib/pharmacies/display-name';
import { KioskDevicesPanel } from '@/components/kiosk/kiosk-devices-panel';
import { AssistantEntitlementAdminPanel } from '@/components/kiosk/assistant-entitlement-admin-panel';
import { PharmacyOrdersPanel } from '@/components/pharmacy-tenant/pharmacy-orders-panel';
import { ClientesTab } from '@/components/pharmacies/tabs/clientes-tab';
import { PharmacyBillingPanel } from '@/components/pharmacies/pharmacy-billing-panel';
import type { PharmacyProduct } from '@/lib/pharmacies/products-types';
import type { KioskDeviceRow } from '@/lib/kiosk/devices';
import type {
  KioskCommercialUiState,
  KioskEntitlementRecord,
} from '@/lib/kiosk/entitlement-status';
import type {
  AssistantCommercialUiState,
  AssistantEntitlementRecord,
} from '@/lib/kiosk/assistant/entitlement-status';
import type { PharmacyUsersCapabilities } from '@/lib/pharmacies/membership-capabilities';
import type { PharmacyHomeEntrypoint } from '@/lib/pharmacies/pharmacy-home-entrypoint';
import { pharmacyPrintPublicUrl } from '@/lib/pharmacies/print-entrypoint-url';
import type { PharmacyOrderSummary } from '@/lib/orders/types';
import type { SaCustomerRow } from '@/lib/platform/sa-customers';
import type { PharmacyBillingProfile } from '@/lib/pharmacies/billing-profile';
import type { EnrichedBillingAuditEntry } from '@/lib/pharmacies/billing-audit-display';
import type { CommercialInvoiceDraftRow } from '@/lib/commercial/invoice-draft-queries';

const tabs = [
  { id: 'general', label: 'General', icon: LayoutDashboard, ready: true },
  { id: 'personalizacion', label: 'Personalización', icon: Palette, ready: true },
  { id: 'comercial', label: 'Comercial y presupuesto', icon: Briefcase, ready: true },
  { id: 'contrato', label: 'Contrato', icon: FileText, ready: true },
  { id: 'facturacion', label: 'Facturación y cobros', icon: BadgeEuro, ready: true },
  { id: 'usuarios', label: 'Usuarios y accesos', icon: Users, ready: true },
  { id: 'catalogo', label: 'Catálogo', icon: Pill, ready: true },
  { id: 'qr', label: 'QR', icon: QrCode, ready: true },
  { id: 'kiosko', label: 'Kiosko', icon: MonitorSmartphone, ready: true },
  { id: 'asistente', label: 'Asistente virtual', icon: Bot, ready: true },
  { id: 'clientes', label: 'Clientes', icon: User, ready: true },
  { id: 'pedidos', label: 'Pedidos', icon: ShoppingCart, ready: true },
  { id: 'actividad', label: 'Actividad', icon: Activity, ready: false },
] as const;

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="h-[18px] w-[18px]" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-0.5 text-sm font-medium text-foreground">
          {value || '—'}
        </p>
      </div>
    </div>
  );
}

function PendingPanel({ title }: { title: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Esta sección todavía no está implementada. No se muestran datos
        ficticios.
      </p>
    </div>
  );
}

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label className="text-sm font-medium">{label}</Label>
      {children}
    </div>
  );
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-400"
    >
      <CheckCircle2 className="h-4 w-4 shrink-0" />
      {message}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {message}
    </div>
  );
}

type GeneralForm = {
  name: string;
  legal_name: string;
  cif: string;
  titular_colegiado: string;
  titular_full_name: string;
  titular_access_email: string;
  official_pharmacy_code: string;
  email: string;
  phone: string;
  web: string;
  address_line: string;
  postal_code: string;
  city: string;
  province: string;
  country: string;
};

type PersonalizationForm = {
  primary_color: string;
  secondary_color: string;
  welcome_message: string;
  visible_name: string;
  schedule: string;
  phone: string;
  whatsapp: string;
  email: string;
};

export function PharmacyDetailClient({
  initialTab = 'general',
  pharmacy: initialPharmacy,
  plans,
  launchSeats,
  launchSeatDetail = null,
  launchSeatEvents = [],
  canManageLaunchSeats = false,
  canGenerateMaterials = false,
  isStagingEnv = false,
  members,
  roles,
  usersCapabilities,
  catalogProducts = [],
  catalogCategories = [],
  catalogTotal = 0,
  catalogPage = 1,
  catalogPageSize = 50,
  catalogLoadError = null,
  catalogMode = 'generic',
  hasMasterProjection = false,
  kioskDevices = [],
  kioskDevicesError = null,
  kioskCommercialUiState = 'not_contracted',
  kioskEntitlement = null,
  kioskModuleUsable = false,
  kioskAsset = null,
  assistantCommercialUiState = 'not_contracted',
  assistantEntitlement = null,
  assistantConsultChannelEligible = false,
  assistantUsageRequestCount = 0,
  assistantUsagePeriodYm = '',
  assistantVoiceDictationEnabled = false,
  assistantCustomerPortalFlagEnabled = false,
  assistantOpenAiConfigured = false,
  homeEntrypoint = null,
  homeEntrypointError = null,
  orders = [],
  ordersError = null,
  pharmacyCustomers = [],
  pharmacyCustomersError = null,
  billingProfile = null,
  billingCanRevealBank = false,
  billingCanWrite = false,
  billingAudit = [],
  invoiceDrafts = [],
  issuerLegalComplete = false,
  pharmacyQuotes = [],
  pharmacyQuotesAvailable = false,
}: {
  /** Tab inicial estable (SSR + cliente) — evita mismatch de hidratación. */
  initialTab?: string;
  pharmacy: PharmacyDetail;
  plans: PlanSummary[];
  launchSeats?: LaunchSeatsSummary;
  launchSeatDetail?: LaunchSeatDetail | null;
  launchSeatEvents?: LaunchSeatEvent[];
  canManageLaunchSeats?: boolean;
  /** SuperAdmin total (servidor): carteles y pack de bienvenida en la pestaña QR. */
  canGenerateMaterials?: boolean;
  /** Servidor: despliegue staging → pestaña QR muestra QR de pruebas + producción. */
  isStagingEnv?: boolean;
  members: PharmacyMember[];
  roles: PharmacyRoleOption[];
  usersCapabilities: PharmacyUsersCapabilities;
  catalogProducts?: PharmacyProduct[];
  catalogCategories?: string[];
  catalogTotal?: number;
  catalogPage?: number;
  catalogPageSize?: number;
  catalogLoadError?: string | null;
  catalogMode?: 'generic' | 'own';
  hasMasterProjection?: boolean;
  kioskDevices?: KioskDeviceRow[];
  kioskDevicesError?: string | null;
  kioskCommercialUiState?: KioskCommercialUiState;
  kioskEntitlement?: KioskEntitlementRecord | null;
  kioskModuleUsable?: boolean;
  kioskAsset?: { assetCode: string; serial: string | null } | null;
  assistantCommercialUiState?: AssistantCommercialUiState;
  assistantEntitlement?: AssistantEntitlementRecord | null;
  assistantConsultChannelEligible?: boolean;
  assistantUsageRequestCount?: number;
  assistantUsagePeriodYm?: string;
  assistantVoiceDictationEnabled?: boolean;
  assistantCustomerPortalFlagEnabled?: boolean;
  assistantOpenAiConfigured?: boolean;
  homeEntrypoint?: PharmacyHomeEntrypoint | null;
  homeEntrypointError?: string | null;
  /** Pedidos reales de la farmacia (solo lectura en SuperAdmin). */
  orders?: PharmacyOrderSummary[];
  ordersError?: string | null;
  pharmacyCustomers?: SaCustomerRow[];
  pharmacyCustomersError?: string | null;
  billingProfile?: PharmacyBillingProfile | null;
  billingCanRevealBank?: boolean;
  billingCanWrite?: boolean;
  billingAudit?: EnrichedBillingAuditEntry[];
  invoiceDrafts?: CommercialInvoiceDraftRow[];
  issuerLegalComplete?: boolean;
  /** Presupuestos comerciales de esta farmacia (solo con permiso de presupuestos). */
  pharmacyQuotes?: CommercialQuoteListItem[];
  pharmacyQuotesAvailable?: boolean;
}) {
  const router = useRouter();
  const [pharmacy, setPharmacy] = React.useState(initialPharmacy);
  const [activeTab, setActiveTab] = React.useState(() =>
    tabs.some((t) => t.id === initialTab) ? initialTab : 'general'
  );

  const [editingGeneral, setEditingGeneral] = React.useState(false);
  const [editingPersonalization, setEditingPersonalization] =
    React.useState(false);
  const [changePlanOpen, setChangePlanOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);

  const [generalForm, setGeneralForm] = React.useState<GeneralForm>({
    name: '',
    legal_name: '',
    cif: '',
    titular_colegiado: '',
    titular_full_name: '',
    titular_access_email: '',
    official_pharmacy_code: '',
    email: '',
    phone: '',
    web: '',
    address_line: '',
    postal_code: '',
    city: '',
    province: '',
    country: 'ES',
  });

  const [personalizationForm, setPersonalizationForm] =
    React.useState<PersonalizationForm>({
      primary_color: DEFAULT_PRIMARY_COLOR,
      secondary_color: DEFAULT_SECONDARY_COLOR,
      welcome_message: '',
      visible_name: '',
      schedule: '',
      phone: '',
      whatsapp: '',
      email: '',
    });

  React.useEffect(() => {
    setPharmacy(initialPharmacy);
  }, [initialPharmacy]);

  const color =
    pharmacy.branding?.primary_color ||
    pharmacy.logo_color ||
    DEFAULT_PRIMARY_COLOR;

  function startEditGeneral() {
    setError(null);
    setSuccess(null);
    setEditingPersonalization(false);
    setGeneralForm({
      name: pharmacy.name ?? '',
      legal_name: pharmacy.legal_name ?? '',
      cif: pharmacy.cif ?? '',
      titular_colegiado: pharmacy.titular_colegiado ?? '',
      titular_full_name: pharmacy.settings?.titular_full_name ?? '',
      titular_access_email: pharmacy.settings?.titular_access_email ?? '',
      official_pharmacy_code: pharmacy.official_pharmacy_code ?? '',
      email: pharmacy.email ?? '',
      phone: pharmacy.phone ?? '',
      web: pharmacy.web ?? '',
      address_line: pharmacy.address_line ?? '',
      postal_code: pharmacy.postal_code ?? '',
      city: pharmacy.city ?? '',
      province: pharmacy.province ?? '',
      country: pharmacy.country ?? 'ES',
    });
    setEditingGeneral(true);
  }

  function startEditPersonalization() {
    setError(null);
    setSuccess(null);
    setEditingGeneral(false);
    setPersonalizationForm({
      primary_color:
        pharmacy.branding?.primary_color || DEFAULT_PRIMARY_COLOR,
      secondary_color:
        pharmacy.branding?.secondary_color || DEFAULT_SECONDARY_COLOR,
      welcome_message: pharmacy.branding?.welcome_message ?? '',
      visible_name: pharmacy.settings?.visible_name ?? '',
      schedule: pharmacy.settings?.schedule ?? '',
      phone: pharmacy.settings?.phone ?? '',
      whatsapp: pharmacy.settings?.whatsapp ?? '',
      email: pharmacy.settings?.email ?? '',
    });
    setEditingPersonalization(true);
  }

  function cancelEdit() {
    setEditingGeneral(false);
    setEditingPersonalization(false);
    setError(null);
    setSaving(false);
  }

  function selectTab(tabId: (typeof tabs)[number]['id']) {
    setActiveTab(tabId);
    cancelEdit();
    setSuccess(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tabId);
      window.history.replaceState(
        null,
        '',
        `${url.pathname}?${url.searchParams.toString()}`
      );
    }
  }

  function refreshKeepingView() {
    const y = typeof window !== 'undefined' ? window.scrollY : 0;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', activeTab);
      window.history.replaceState(
        null,
        '',
        `${url.pathname}?${url.searchParams.toString()}`
      );
    }
    router.refresh();
    window.setTimeout(() => window.scrollTo({ top: y }), 50);
    window.setTimeout(() => window.scrollTo({ top: y }), 250);
  }

  async function saveGeneral() {
    if (saving) return;
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const result = await updatePharmacyGeneralAction(pharmacy.id, {
        name: generalForm.name,
        legal_name: generalForm.legal_name,
        cif: generalForm.cif,
        titular_colegiado: generalForm.titular_colegiado,
        titular_full_name: generalForm.titular_full_name,
        titular_access_email: generalForm.titular_access_email,
        official_pharmacy_code: generalForm.official_pharmacy_code,
        email: generalForm.email,
        phone: generalForm.phone,
        web: generalForm.web,
        address_line: generalForm.address_line,
        postal_code: generalForm.postal_code,
        city: generalForm.city,
        province: generalForm.province,
        country: generalForm.country,
      });

      if (!result.ok) {
        setError(result.error);
        setSaving(false);
        return;
      }

      setPharmacy((prev) => ({
        ...prev,
        name: generalForm.name.trim(),
        legal_name: generalForm.legal_name.trim() || null,
        cif: generalForm.cif.trim() || null,
        titular_colegiado: generalForm.titular_colegiado.trim() || null,
        official_pharmacy_code:
          generalForm.official_pharmacy_code.trim() || null,
        email: generalForm.email.trim() || null,
        phone: generalForm.phone.trim() || null,
        web: generalForm.web.trim() || null,
        address_line: generalForm.address_line.trim() || null,
        postal_code: generalForm.postal_code.trim() || null,
        city: generalForm.city.trim() || null,
        province: generalForm.province.trim() || null,
        country: generalForm.country.trim() || 'ES',
      }));
      setEditingGeneral(false);
      setSuccess('Cambios guardados correctamente.');
      refreshKeepingView();
    } catch {
      setError('No se han podido guardar los cambios. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  async function savePersonalization() {
    if (saving) return;
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const result = await updatePharmacyPersonalizationAction(
        pharmacy.id,
        {
          primary_color: personalizationForm.primary_color,
          secondary_color: personalizationForm.secondary_color,
          welcome_message: personalizationForm.welcome_message,
        },
        {
          visible_name: personalizationForm.visible_name,
          schedule: personalizationForm.schedule,
          phone: personalizationForm.phone,
          whatsapp: personalizationForm.whatsapp,
          email: personalizationForm.email,
        }
      );

      if (!result.ok) {
        setError(result.error);
        setSaving(false);
        return;
      }

      const primary = personalizationForm.primary_color.trim() || null;
      const secondary = personalizationForm.secondary_color.trim() || null;

      setPharmacy((prev) => ({
        ...prev,
        branding: {
          pharmacy_id: prev.id,
          logo_url: prev.branding?.logo_url ?? null,
          primary_color: primary,
          secondary_color: secondary,
          accent_color: prev.branding?.accent_color ?? null,
          font_family: prev.branding?.font_family ?? null,
          border_radius: prev.branding?.border_radius ?? null,
          kiosk_wallpaper_url: prev.branding?.kiosk_wallpaper_url ?? null,
          welcome_message:
            personalizationForm.welcome_message.trim() || null,
        },
        settings: {
          pharmacy_id: prev.id,
          visible_name: personalizationForm.visible_name.trim() || null,
          schedule: personalizationForm.schedule.trim() || null,
          phone: personalizationForm.phone.trim() || null,
          whatsapp: personalizationForm.whatsapp.trim() || null,
          email: personalizationForm.email.trim() || null,
          timezone: prev.settings?.timezone || 'Europe/Madrid',
        },
      }));
      setEditingPersonalization(false);
      setSuccess('Personalización guardada correctamente.');
      refreshKeepingView();
    } catch {
      setError('No se han podido guardar los cambios. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex items-center gap-2 text-sm">
        <Link
          href="/farmacias"
          className="flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Farmacias
        </Link>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
        <div className="flex flex-col gap-4 p-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <PharmacyLogo
              name={pharmacy.name}
              logoUrl={pharmacy.branding?.logo_url}
              logoColor={color}
              size={64}
              rounded="2xl"
              className="shadow-soft"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-foreground">
                  {pharmacy.name}
                </h1>
                <StatusBadge tone={toneForPharmacyStatus(pharmacy.status)}>
                  {PHARMACY_STATUS_LABELS[pharmacy.status] ?? pharmacy.status}
                </StatusBadge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {[pharmacy.legal_name, pharmacy.city, pharmacy.province]
                  .filter(Boolean)
                  .join(' · ') || '—'}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <span>
                    Plan:{' '}
                    <span className="font-medium text-foreground">
                      {pharmacyPlanDisplayLabel({
                        openTrialStatus: pharmacy.commercialTrial?.status,
                        openTrialSku:
                          (pharmacy.commercialTrial as { trial_plan_sku?: string | null } | null)
                            ?.trial_plan_sku ?? null,
                        planKey: pharmacy.plan?.key,
                        planName: pharmacy.plan?.name,
                      })}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setChangePlanOpen(true)}
                  >
                    {pharmacy.commercialTrial &&
                    ['ready', 'active', 'extended'].includes(
                      pharmacy.commercialTrial.status
                    )
                      ? 'Cambiar plan en prueba'
                      : 'Cambiar plan'}
                  </Button>
                </span>
                {pharmacy.commercialTrial &&
                (pharmacy.commercialTrial.status === 'ready' ||
                  pharmacy.commercialTrial.status === 'draft' ||
                  pharmacy.commercialTrial.status === 'active' ||
                  pharmacy.commercialTrial.status === 'extended') ? (
                  <span>
                    Piloto:{' '}
                    <span className="font-medium text-foreground">
                      {pharmacy.commercialTrial.status === 'ready' ||
                      pharmacy.commercialTrial.status === 'draft'
                        ? 'preparado, pendiente de activación'
                        : pharmacy.commercialTrial.status === 'extended'
                          ? 'activo (ampliado)'
                          : 'activo'}
                    </span>
                  </span>
                ) : !pharmacy.subscription &&
                  (pharmacy.plan?.key === 'registered' ||
                    pharmacy.status === 'pending_setup') ? (
                  <Button asChild variant="outline" size="sm" className="h-7">
                    <Link
                      href={`/tarifas?tab=pilotos&pharmacyId=${encodeURIComponent(pharmacy.id)}`}
                    >
                      Preparar piloto comercial
                    </Link>
                  </Button>
                ) : pharmacy.subscription ? (
                  <span>
                    Suscripción:{' '}
                    <span className="font-medium text-foreground">
                      {SUBSCRIPTION_STATUS_LABELS[
                        pharmacy.subscription.status
                      ] ?? pharmacy.subscription.status}
                    </span>
                    {pharmacy.subscription.provider
                      ? ` · ${pharmacy.subscription.provider}`
                      : ''}
                  </span>
                ) : null}
                <span>
                  Alta:{' '}
                  <span className="font-medium text-foreground">
                    {formatDate(pharmacy.created_at)}
                  </span>
                </span>
              </div>
            </div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/farmacias">Volver al listado</Link>
          </Button>
        </div>

        <div className="border-t border-border px-3">
          <div className="flex items-center gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={cn(
                    'flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors',
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                  {!tab.ready && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      Pronto
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {success && activeTab !== 'usuarios' ? (
        <SuccessBanner message={success} />
      ) : null}

      <div>
        {activeTab === 'general' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Datos generales
              </h2>
              {!editingGeneral ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={startEditGeneral}
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </Button>
              ) : null}
            </div>

            {editingGeneral ? (
              <div className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Nombre comercial *" className="sm:col-span-2">
                    <Input
                      value={generalForm.name}
                      onChange={(e) =>
                        setGeneralForm((f) => ({ ...f, name: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Razón social">
                    <Input
                      value={generalForm.legal_name}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          legal_name: e.target.value,
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="CIF / NIF">
                    <Input
                      value={generalForm.cif}
                      onChange={(e) =>
                        setGeneralForm((f) => ({ ...f, cif: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Nombre y apellidos del titular" className="sm:col-span-2">
                    <Input
                      value={generalForm.titular_full_name}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          titular_full_name: e.target.value,
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Email de acceso del titular">
                    <Input
                      type="email"
                      value={generalForm.titular_access_email}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          titular_access_email: e.target.value,
                        }))
                      }
                      disabled={saving}
                      placeholder="Distinto del contacto público y de facturación"
                    />
                  </Field>
                  <Field label="Nº colegiado/a titular">
                    <Input
                      value={generalForm.titular_colegiado}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          titular_colegiado: e.target.value,
                        }))
                      }
                      disabled={saving}
                      placeholder="Opcional"
                    />
                  </Field>
                  <Field label="Código oficial de farmacia">
                    <Input
                      value={generalForm.official_pharmacy_code}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          official_pharmacy_code: e.target.value,
                        }))
                      }
                      disabled={saving}
                      placeholder="Opcional · no es el QR ni el id interno"
                    />
                  </Field>
                  <Field label="Email de contacto público">
                    <Input
                      type="email"
                      value={generalForm.email}
                      onChange={(e) =>
                        setGeneralForm((f) => ({ ...f, email: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Teléfono">
                    <Input
                      value={generalForm.phone}
                      onChange={(e) =>
                        setGeneralForm((f) => ({ ...f, phone: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Web" className="sm:col-span-2">
                    <Input
                      value={generalForm.web}
                      onChange={(e) =>
                        setGeneralForm((f) => ({ ...f, web: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Dirección" className="sm:col-span-2">
                    <Input
                      value={generalForm.address_line}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          address_line: e.target.value,
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Código postal">
                    <Input
                      value={generalForm.postal_code}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          postal_code: e.target.value,
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Ciudad">
                    <Input
                      value={generalForm.city}
                      onChange={(e) =>
                        setGeneralForm((f) => ({ ...f, city: e.target.value }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="Provincia">
                    <Input
                      value={generalForm.province}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          province: e.target.value,
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                  <Field label="País">
                    <Input
                      value={generalForm.country}
                      onChange={(e) =>
                        setGeneralForm((f) => ({
                          ...f,
                          country: e.target.value,
                        }))
                      }
                      disabled={saving}
                    />
                  </Field>
                </div>

                {error ? (
                  <div className="mt-4">
                    <ErrorBanner message={error} />
                  </div>
                ) : null}

                <div className="mt-6 flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={cancelEdit}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={saving || !generalForm.name.trim()}
                    onClick={() => void saveGeneral()}
                    className="gap-1.5"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    {saving ? 'Guardando…' : 'Guardar cambios'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-6 text-center">
                  <PharmacyLogo
                    name={pharmacy.name}
                    logoUrl={pharmacy.branding?.logo_url}
                    logoColor={color}
                    size={80}
                    rounded="2xl"
                    className="mx-auto shadow-soft"
                  />
                  <h3 className="mt-4 text-base font-semibold text-foreground">
                    {pharmacy.settings?.visible_name || pharmacy.name}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {pharmacy.legal_name || '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-2 sm:p-4 lg:col-span-2">
                  <div className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                    <div className="divide-y divide-border sm:border-r sm:border-border sm:pr-6">
                      <InfoRow
                        icon={CreditCard}
                        label="CIF"
                        value={pharmacy.cif}
                      />
                      <InfoRow
                        icon={CreditCard}
                        label="Titular"
                        value={pharmacy.settings?.titular_full_name}
                      />
                      <InfoRow
                        icon={Mail}
                        label="Email de acceso del titular"
                        value={pharmacy.settings?.titular_access_email}
                      />
                      <InfoRow
                        icon={CreditCard}
                        label="Nº colegiado/a titular"
                        value={pharmacy.titular_colegiado}
                      />
                      <InfoRow
                        icon={CreditCard}
                        label="Código oficial de farmacia"
                        value={pharmacy.official_pharmacy_code}
                      />
                      <InfoRow
                        icon={MapPin}
                        label="Dirección"
                        value={[pharmacy.address_line, pharmacy.postal_code]
                          .filter(Boolean)
                          .join(', ')}
                      />
                      <InfoRow
                        icon={MapPin}
                        label="Ciudad"
                        value={pharmacy.city}
                      />
                      <InfoRow
                        icon={MapPin}
                        label="Provincia"
                        value={pharmacy.province}
                      />
                      <InfoRow
                        icon={MapPin}
                        label="País"
                        value={pharmacy.country}
                      />
                    </div>
                    <div className="divide-y divide-border sm:pl-6">
                      <InfoRow
                        icon={Phone}
                        label="Teléfono"
                        value={pharmacy.phone}
                      />
                      <InfoRow
                        icon={Mail}
                        label="Email de contacto público"
                        value={pharmacy.email}
                      />
                      <InfoRow icon={Globe} label="Web" value={pharmacy.web} />
                      <InfoRow
                        icon={Calendar}
                        label="Creada"
                        value={formatDate(pharmacy.created_at)}
                      />
                      <InfoRow
                        icon={CreditCard}
                        label="Plan"
                        value={pharmacy.plan?.name}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'personalizacion' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Personalización
              </h2>
              {!editingPersonalization ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={startEditPersonalization}
                >
                  <Pencil className="h-3.5 w-3.5" /> Editar
                </Button>
              ) : null}
            </div>

            <PharmacyLogoManager
              pharmacyId={pharmacy.id}
              pharmacyName={pharmacy.name}
              logoUrl={pharmacy.branding?.logo_url ?? null}
              logoColor={color}
              canManage
              onLogoChange={(logoUrl) =>
                setPharmacy((prev) => ({
                  ...prev,
                  branding: {
                    pharmacy_id: prev.id,
                    logo_url: logoUrl,
                    primary_color: prev.branding?.primary_color ?? null,
                    secondary_color: prev.branding?.secondary_color ?? null,
                    accent_color: prev.branding?.accent_color ?? null,
                    font_family: prev.branding?.font_family ?? null,
                    border_radius: prev.branding?.border_radius ?? null,
                    kiosk_wallpaper_url:
                      prev.branding?.kiosk_wallpaper_url ?? null,
                    welcome_message: prev.branding?.welcome_message ?? null,
                  },
                }))
              }
            />

            {editingPersonalization ? (
              <div className="rounded-xl border border-border bg-card p-5 shadow-soft sm:p-6">
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold text-foreground">
                      Branding
                    </h3>
                    <Field label="Color primario">
                      <div className="flex items-center gap-2">
                        <Input
                          type="color"
                          value={
                            personalizationForm.primary_color ||
                            DEFAULT_PRIMARY_COLOR
                          }
                          onChange={(e) =>
                            setPersonalizationForm((f) => ({
                              ...f,
                              primary_color: e.target.value,
                            }))
                          }
                          className="h-10 w-14 cursor-pointer p-1"
                          disabled={saving}
                        />
                        <Input
                          value={personalizationForm.primary_color}
                          onChange={(e) =>
                            setPersonalizationForm((f) => ({
                              ...f,
                              primary_color: e.target.value,
                            }))
                          }
                          placeholder="#2EC4C7"
                          disabled={saving}
                        />
                      </div>
                    </Field>
                    <Field label="Color secundario">
                      <div className="flex items-center gap-2">
                        <Input
                          type="color"
                          value={
                            personalizationForm.secondary_color ||
                            DEFAULT_SECONDARY_COLOR
                          }
                          onChange={(e) =>
                            setPersonalizationForm((f) => ({
                              ...f,
                              secondary_color: e.target.value,
                            }))
                          }
                          className="h-10 w-14 cursor-pointer p-1"
                          disabled={saving}
                        />
                        <Input
                          value={personalizationForm.secondary_color}
                          onChange={(e) =>
                            setPersonalizationForm((f) => ({
                              ...f,
                              secondary_color: e.target.value,
                            }))
                          }
                          placeholder="#0EA5E9"
                          disabled={saving}
                        />
                      </div>
                    </Field>
                    <Field label="Mensaje de bienvenida">
                      <Textarea
                        value={personalizationForm.welcome_message}
                        onChange={(e) =>
                          setPersonalizationForm((f) => ({
                            ...f,
                            welcome_message: e.target.value,
                          }))
                        }
                        rows={3}
                        disabled={saving}
                      />
                    </Field>
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-sm font-semibold text-foreground">
                      Ajustes
                    </h3>
                    <Field label="Nombre visible">
                      <Input
                        value={personalizationForm.visible_name}
                        onChange={(e) =>
                          setPersonalizationForm((f) => ({
                            ...f,
                            visible_name: e.target.value,
                          }))
                        }
                        disabled={saving}
                      />
                    </Field>
                    <Field label="Horario">
                      <Input
                        value={personalizationForm.schedule}
                        onChange={(e) =>
                          setPersonalizationForm((f) => ({
                            ...f,
                            schedule: e.target.value,
                          }))
                        }
                        disabled={saving}
                      />
                    </Field>
                    <Field label="Teléfono">
                      <Input
                        value={personalizationForm.phone}
                        onChange={(e) =>
                          setPersonalizationForm((f) => ({
                            ...f,
                            phone: e.target.value,
                          }))
                        }
                        disabled={saving}
                      />
                    </Field>
                    <Field label="WhatsApp">
                      <Input
                        value={personalizationForm.whatsapp}
                        onChange={(e) =>
                          setPersonalizationForm((f) => ({
                            ...f,
                            whatsapp: e.target.value,
                          }))
                        }
                        disabled={saving}
                      />
                    </Field>
                    <Field label="Email">
                      <Input
                        type="email"
                        value={personalizationForm.email}
                        onChange={(e) =>
                          setPersonalizationForm((f) => ({
                            ...f,
                            email: e.target.value,
                          }))
                        }
                        disabled={saving}
                      />
                    </Field>
                    <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                      Zona horaria: Europe/Madrid (fija en V1)
                    </div>
                  </div>
                </div>

                {error ? (
                  <div className="mt-4">
                    <ErrorBanner message={error} />
                  </div>
                ) : null}

                <div className="mt-6 flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={cancelEdit}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void savePersonalization()}
                    className="gap-1.5"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : null}
                    {saving ? 'Guardando…' : 'Guardar cambios'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-card p-5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Branding
                  </h3>
                  <div className="mt-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">Logo</span>
                      <span className="font-medium text-foreground">
                        {pharmacy.branding?.logo_url ? 'Configurado' : 'Sin logo'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">
                        Color primario
                      </span>
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <span
                          className="h-5 w-5 rounded-full border border-border"
                          style={{
                            backgroundColor:
                              pharmacy.branding?.primary_color || color,
                          }}
                        />
                        {pharmacy.branding?.primary_color || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">
                        Color secundario
                      </span>
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <span
                          className="h-5 w-5 rounded-full border border-border"
                          style={{
                            backgroundColor:
                              pharmacy.branding?.secondary_color ||
                              DEFAULT_SECONDARY_COLOR,
                          }}
                        />
                        {pharmacy.branding?.secondary_color || '—'}
                      </span>
                    </div>
                    <div>
                      <p className="text-muted-foreground">
                        Mensaje de bienvenida
                      </p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.branding?.welcome_message || '—'}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-card p-5">
                  <h3 className="text-sm font-semibold text-foreground">
                    Ajustes
                  </h3>
                  <div className="mt-4 space-y-3 text-sm">
                    <div>
                      <p className="text-muted-foreground">Nombre visible</p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.settings?.visible_name || pharmacy.name}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Horario</p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.settings?.schedule || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Teléfono</p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.settings?.phone || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">WhatsApp</p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.settings?.whatsapp || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Email</p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.settings?.email || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Zona horaria</p>
                      <p className="mt-1 font-medium text-foreground">
                        {pharmacy.settings?.timezone || 'Europe/Madrid'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'usuarios' && (
          <PharmacyUsersPanel
            pharmacyId={pharmacy.id}
            pharmacyName={pharmacy.name}
            // Titular = representante de Facturación (nunca admin_contact_name).
            suggestedFullName={
              pharmacy.settings?.titular_full_name?.trim() ||
              billingProfile?.representativeName?.trim() ||
              ''
            }
            suggestedAccessEmail={
              pharmacy.settings?.titular_access_email?.trim() ?? ''
            }
            publicEmail={pharmacy.email ?? null}
            billingEmail={billingProfile?.billingEmail ?? null}
            members={members}
            roles={roles}
            capabilities={usersCapabilities}
            onSuccessMessage={() => {
              // Feedback solo en el panel Usuarios (evitar banner duplicado).
              setSuccess(null);
              setError(null);
            }}
          />
        )}

        {activeTab === 'catalogo' && (
          <CatalogoTab
            pharmacyId={pharmacy.id}
            pharmacyName={pharmacy.name}
            products={catalogProducts}
            categories={catalogCategories}
            total={catalogTotal}
            page={catalogPage}
            pageSize={catalogPageSize}
            loadError={catalogLoadError}
            catalogMode={catalogMode}
            hasMasterProjection={hasMasterProjection}
          />
        )}

        {activeTab === 'kiosko' && (
          <KioskDevicesPanel
            pharmacyId={pharmacy.id}
            devices={kioskDevices}
            loadError={kioskDevicesError}
            commercialUiState={kioskCommercialUiState}
            entitlement={kioskEntitlement}
            moduleUsable={kioskModuleUsable}
            assetCode={kioskAsset?.assetCode ?? null}
            equipmentSerial={kioskAsset?.serial ?? null}
            showAdminControls
          />
        )}

        {activeTab === 'asistente' && (
          <AssistantEntitlementAdminPanel
            pharmacyId={pharmacy.id}
            uiState={assistantCommercialUiState}
            entitlement={assistantEntitlement}
            usageRequestCount={assistantUsageRequestCount}
            usagePeriodYm={assistantUsagePeriodYm}
            voiceDictationEnabled={assistantVoiceDictationEnabled}
            customerPortalFlagEnabled={assistantCustomerPortalFlagEnabled}
            openAiConfigured={assistantOpenAiConfigured}
            consultChannelEligible={assistantConsultChannelEligible}
          />
        )}

        {activeTab === 'qr' && (
          <QrTab
            pharmacyName={resolvePharmacyDisplayName({
              visibleName: pharmacy.settings?.visible_name,
              name: pharmacy.name,
            })}
            pharmacyLogoUrl={pharmacy.branding?.logo_url ?? null}
            pharmacyPrimaryColor={pharmacy.branding?.primary_color ?? null}
            entrypoint={homeEntrypoint}
            loadError={homeEntrypointError}
            publicUrlOverride={
              homeEntrypoint?.publicId
                ? pharmacyPrintPublicUrl(homeEntrypoint.publicId)
                : null
            }
            canGenerateMaterials={canGenerateMaterials}
            isStagingEnv={isStagingEnv}
          />
        )}

        {activeTab === 'comercial' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-5 text-sm shadow-soft">
              <p className="font-medium text-foreground">
                Comercial y presupuesto
              </p>
              <p className="mt-1 text-muted-foreground">
                Presupuestos, tarifas y plazas promocionales. Aceptar un
                presupuesto no activa servicios, no firma contratos ni genera
                cobros.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm" className="bg-teal-600 text-white hover:bg-teal-700">
                  <Link
                    href={`/tarifas?tab=simulador&pharmacyId=${encodeURIComponent(pharmacy.id)}`}
                  >
                    + Nuevo presupuesto
                  </Link>
                </Button>
                {!pharmacy.subscription &&
                !(
                  pharmacy.commercialTrial &&
                  ['ready', 'draft', 'active', 'extended'].includes(
                    pharmacy.commercialTrial.status
                  )
                ) ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link
                      href={`/tarifas?tab=pilotos&pharmacyId=${encodeURIComponent(pharmacy.id)}`}
                    >
                      Preparar piloto comercial
                    </Link>
                  </Button>
                ) : null}
                <Button asChild variant="outline" size="sm">
                  <Link href="/tarifas">Tarifas y simulador</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/presupuestos">Presupuestos</Link>
                </Button>
              </div>
            </div>
            <CommercialPlanCoherencePanel
              pharmacyId={pharmacy.id}
              pharmacyName={pharmacy.name}
              activePlanLabel={pharmacyPlanDisplayLabel({
                planKey: pharmacy.plan?.key ?? null,
                planName: pharmacy.plan?.name ?? null,
              })}
              quotes={pharmacyQuotes}
              quotesAvailable={pharmacyQuotesAvailable}
              launchSeat={launchSeatDetail}
            />
            {launchSeats ? (
              <LaunchPromoPharmacyBlock
                pharmacyId={pharmacy.id}
                currentPlanKey={pharmacy.plan?.key ?? null}
                summary={launchSeats}
                seat={launchSeatDetail}
                events={launchSeatEvents}
                canManage={canManageLaunchSeats}
              />
            ) : null}
            <ImplantationPaymentsPanel
              pharmacyId={pharmacy.id}
              canManage={canManageLaunchSeats}
            />
          </div>
        )}

        {activeTab === 'contrato' && (
          <div className="space-y-6">
            <div className="rounded-xl border border-border bg-card p-5 text-sm shadow-soft">
              <p className="font-medium text-foreground">Contrato</p>
              <p className="mt-1 text-muted-foreground">
                Borradores contractuales desde presupuesto aceptado. La firma
                requiere datos del emisor y de la farmacia completos; no activa
                el servicio.
              </p>
              <div className="mt-3">
                <Button asChild variant="outline" size="sm">
                  <Link href="/contratos">Abrir espacio de contratos</Link>
                </Button>
              </div>
            </div>
            <PharmacySubscriptionPanel
              pharmacy={pharmacy}
              launchSeatActive={Boolean(launchSeats?.pharmacyHasActiveSeat)}
            />
          </div>
        )}

        {activeTab === 'facturacion' && billingProfile ? (
          <PharmacyBillingPanel
            pharmacyId={pharmacy.id}
            pharmacy={{
              name: pharmacy.name,
              legal_name: pharmacy.legal_name,
              cif: pharmacy.cif,
              email: pharmacy.email,
              titular_full_name: pharmacy.settings?.titular_full_name ?? null,
              phone: pharmacy.phone,
              address_line: pharmacy.address_line,
              postal_code: pharmacy.postal_code,
              city: pharmacy.city,
              province: pharmacy.province,
              country: pharmacy.country,
            }}
            initialProfile={billingProfile}
            canRevealBank={billingCanRevealBank}
            canWrite={billingCanWrite}
            auditEntries={billingAudit}
            invoiceDrafts={invoiceDrafts}
            issuerLegalComplete={issuerLegalComplete}
          />
        ) : null}

        {activeTab === 'pedidos' &&
          (ordersError ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-6 text-sm text-destructive">
              {ordersError}
            </p>
          ) : (
            <PharmacyOrdersPanel
              pharmacyId={pharmacy.id}
              pharmacyName={pharmacy.name}
              initialOrders={orders}
              canManage={false}
            />
          ))}

        {activeTab === 'clientes' && (
          <ClientesTab
            customers={pharmacyCustomers}
            error={pharmacyCustomersError}
          />
        )}

        {activeTab !== 'general' &&
          activeTab !== 'personalizacion' &&
          activeTab !== 'comercial' &&
          activeTab !== 'usuarios' &&
          activeTab !== 'catalogo' &&
          activeTab !== 'kiosko' &&
          activeTab !== 'asistente' &&
          activeTab !== 'qr' &&
          activeTab !== 'contrato' &&
          activeTab !== 'facturacion' &&
          activeTab !== 'pedidos' &&
          activeTab !== 'clientes' && (
          <PendingPanel
            title={tabs.find((t) => t.id === activeTab)?.label ?? 'Sección'}
          />
        )}
      </div>

      <ChangePlanDialog
        open={changePlanOpen}
        onOpenChange={setChangePlanOpen}
        pharmacyId={pharmacy.id}
        currentPlan={pharmacy.plan}
        plans={plans}
        launchSeats={launchSeats}
        hasOpenTrial={Boolean(
          pharmacy.commercialTrial &&
            ['ready', 'active', 'extended'].includes(
              pharmacy.commercialTrial.status
            )
        )}
        openTrialSku={
          (pharmacy.commercialTrial as { trial_plan_sku?: string | null } | null)
            ?.trial_plan_sku ?? null
        }
        onSuccess={(plan) => {
          setPharmacy((prev) => ({
            ...prev,
            plan,
            subscription: prev.subscription
              ? { ...prev.subscription, plan }
              : prev.subscription,
          }));
          setSuccess(
            pharmacy.commercialTrial &&
              ['ready', 'active', 'extended'].includes(
                pharmacy.commercialTrial.status
              )
              ? `Plan en prueba actualizado a ${plan.name}.`
              : `Plan actualizado a ${plan.name}.`
          );
          setError(null);
          refreshKeepingView();
        }}
      />
    </div>
  );
}
