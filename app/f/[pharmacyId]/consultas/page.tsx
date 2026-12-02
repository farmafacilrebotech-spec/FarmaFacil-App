import { MessageSquarePlus } from 'lucide-react';
import { redirect } from 'next/navigation';

import { PharmacyAssistantConsultsPanel } from '@/components/kiosk/pharmacy-assistant-consults-panel';
import { PharmacyTenantModulePage } from '@/components/pharmacy-tenant/pharmacy-tenant-module-page';
import {
  requireConsultsManage,
  requireConsultsView,
} from '@/lib/kiosk/assistant/consults/authz';
import {
  getPharmacyAssistantPendingConsultCount,
  listPharmacyAssistantConsults,
} from '@/lib/kiosk/assistant/consults/queries';

export const dynamic = 'force-dynamic';

export default async function PharmacyConsultasPage({
  params,
}: {
  params: { pharmacyId: string };
}) {
  const pharmacyId = params.pharmacyId;
  const view = await requireConsultsView(pharmacyId);

  if (!view.ok) {
    return (
      <PharmacyTenantModulePage
        title="Consultas al farmacéutico"
        description="Bandeja de mensajes de clientes (área digital y histórico de kiosko)"
        icon={MessageSquarePlus}
        moduleTitle="Sin acceso"
        moduleDescription={view.error}
      />
    );
  }

  const [listed, counted, manage] = await Promise.all([
    listPharmacyAssistantConsults(pharmacyId, { limit: 80 }),
    getPharmacyAssistantPendingConsultCount(pharmacyId),
    requireConsultsManage(pharmacyId),
  ]);

  if (!listed.ok) {
    return (
      <PharmacyTenantModulePage
        title="Consultas al farmacéutico"
        description="Bandeja de mensajes de clientes"
        icon={MessageSquarePlus}
        moduleTitle="Error"
        moduleDescription={listed.error}
      />
    );
  }

  return (
    <PharmacyTenantModulePage
      title="Consultas al farmacéutico"
      description="Mensajes del área cliente y legado de kiosko. Responde sin compartir el historial del chat."
      icon={MessageSquarePlus}
      moduleTitle="Bandeja"
      moduleDescription=""
    >
      <PharmacyAssistantConsultsPanel
        pharmacyId={pharmacyId}
        initialConsults={listed.consults}
        initialPendingCount={counted.ok ? counted.count : 0}
        canManage={manage.ok}
      />
    </PharmacyTenantModulePage>
  );
}

/** Compat: antigua ruta bajo asistente. */
export async function PharmacyAssistantConsultasRedirect({
  pharmacyId,
}: {
  pharmacyId: string;
}) {
  redirect(`/f/${pharmacyId}/consultas`);
}
