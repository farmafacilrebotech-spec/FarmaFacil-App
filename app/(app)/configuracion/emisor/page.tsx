import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { createClient } from '@/lib/supabase/server';
import { hasPlatformPermission } from '@/lib/auth/platform';
import { IssuerProfileForm } from '@/components/configuracion/issuer-profile-form';
import { issuerLegalCompleteness } from '@/lib/issuer/platform-issuer';

export const dynamic = 'force-dynamic';

export default async function EmisorConfigPage() {
  const canManage = await hasPlatformPermission('platform.subscriptions.manage');
  if (!canManage.ok) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <PageHeader title="Emisor corporativo" description="Acceso restringido." />
        <p className="text-sm text-muted-foreground">
          Solo SuperAdmin puede gestionar los datos del emisor.
        </p>
      </div>
    );
  }

  const supabase = createClient();
  const { data } = await supabase
    .from('platform_issuer_profile')
    .select(
      'id, commercial_name, legal_name, tax_id, fiscal_address, phone, billing_email, web, bank_iban, bank_holder, bank_bic, commercial_registry, representative_name, representative_nif, representative_title, invoice_series_prefix, notes, is_current'
    )
    .eq('is_current', true)
    .maybeSingle();

  const legal = issuerLegalCompleteness({
    legal_name: data?.legal_name,
    tax_id: data?.tax_id,
    fiscal_address: data?.fiscal_address,
    representative_name: data?.representative_name,
    representative_nif: data?.representative_nif,
    representative_title: data?.representative_title,
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/configuracion"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Configuración
        </Link>
      </div>
      <PageHeader
        title="Datos del emisor"
        description="Fuente única para presupuestos, contratos y facturas. No inventar NIF, domicilio ni IBAN. Históricos conservan su snapshot."
      />
      {!legal.complete ? (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
          Datos legales incompletos ({legal.missing.join(', ') || '—'}). Se
          permiten borradores; firma y emisión definitiva bloqueadas.
        </p>
      ) : (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-sm">
          Datos legales del emisor completos para firma/emisión.
        </p>
      )}
      <IssuerProfileForm
        initial={{
          id: data?.id ?? null,
          commercialName: data?.commercial_name ?? 'FarmaFácil',
          legalName: data?.legal_name ?? '',
          taxId: data?.tax_id ?? '',
          fiscalAddress: data?.fiscal_address ?? '',
          phone: data?.phone ?? '',
          billingEmail: data?.billing_email ?? '',
          web: data?.web ?? '',
          bankIban: data?.bank_iban ?? '',
          bankHolder: data?.bank_holder ?? '',
          bankBic: data?.bank_bic ?? '',
          commercialRegistry: data?.commercial_registry ?? '',
          representativeName: data?.representative_name ?? '',
          representativeNif: data?.representative_nif ?? '',
          representativeTitle: data?.representative_title ?? '',
          invoiceSeriesPrefix: data?.invoice_series_prefix ?? '',
          notes: data?.notes ?? '',
        }}
      />
    </div>
  );
}
