import { displayNameFromIdentity } from '@/lib/format';
import { pharmacyRoleLabel } from '@/lib/pharmacies/role-labels';
import type { PharmacyTenantContext } from '@/lib/pharmacies/tenant';
import type { TenantSubscriptionSummary } from '@/lib/pharmacies/tenant-subscription-summary';
import { PageHeader } from '@/components/shared/page-header';
import { PharmacyLogo } from '@/components/brand';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { PharmacyTenantSubscriptionCard } from '@/components/pharmacy-tenant/pharmacy-tenant-subscription-card';
import { PharmacyTenantPublicContactForm } from '@/components/pharmacy-tenant/pharmacy-tenant-public-contact-form';

export function PharmacyTenantSettings({
  context,
  subscriptionSummary = null,
  publicContact,
}: {
  context: PharmacyTenantContext;
  /** Solo OWNER/ADMIN; null = no mostrar sección. */
  subscriptionSummary?: TenantSubscriptionSummary | null;
  publicContact: {
    canEdit: boolean;
    schedule: string;
    phone: string;
    whatsapp: string;
    email: string;
  };
}) {
  const userLabel = displayNameFromIdentity(
    context.profile.fullName,
    context.profile.email
  );
  const roleLabel = pharmacyRoleLabel(context.membership.roleKey);
  const logoColor = context.pharmacy.logoColor || '#0d9488';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Configuración"
        description="Información de tu farmacia y de tu acceso"
      />

      {subscriptionSummary ? (
        <PharmacyTenantSubscriptionCard summary={subscriptionSummary} />
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-border bg-muted/30 px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">
            Horario y contacto públicos
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Editable por propietario y administrador. Alimenta el asistente y
            las FAQs.
          </p>
        </div>
        <PharmacyTenantPublicContactForm
          pharmacyId={context.pharmacy.id}
          canEdit={publicContact.canEdit}
          initial={{
            schedule: publicContact.schedule,
            phone: publicContact.phone,
            whatsapp: publicContact.whatsapp,
            email: publicContact.email,
          }}
        />
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-border bg-muted/30 px-6 py-4">
          <h2 className="text-sm font-semibold text-foreground">Logo</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Solo FarmaFácil (SuperAdmin) puede cambiar el logo, previa solicitud
            escrita del titular.
          </p>
        </div>
        <div className="flex items-center gap-4 p-6">
          <PharmacyLogo
            name={context.pharmacy.name}
            logoUrl={context.pharmacy.logoUrl}
            logoColor={logoColor}
            size={64}
            rounded="2xl"
          />
          <p className="text-sm text-muted-foreground">
            {context.pharmacy.logoUrl
              ? 'Logo configurado por FarmaFácil.'
              : 'Sin logo configurado.'}
          </p>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center gap-4 border-b border-border bg-muted/30 px-6 py-5">
          <PharmacyLogo
            name={context.pharmacy.name}
            logoUrl={context.pharmacy.logoUrl}
            logoColor={logoColor}
            size={56}
            rounded="2xl"
          />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-foreground">
              {context.pharmacy.name}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Panel de farmacia FarmaFácil
            </p>
          </div>
        </div>

        <dl className="grid gap-6 p-6 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Farmacia
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {context.pharmacy.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Tu rol
            </dt>
            <dd className="mt-1">
              <Badge variant="secondary">{roleLabel}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Usuario
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {userLabel}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Email
            </dt>
            <dd className="mt-1 text-sm font-medium text-foreground">
              {context.profile.email}
            </dd>
          </div>
        </dl>

        <p className="border-t border-border px-6 py-4 text-xs text-muted-foreground">
          Nombre comercial, dirección completa y datos identificativos: solo
          FarmaFácil (SuperAdmin).
        </p>
      </Card>
    </div>
  );
}
