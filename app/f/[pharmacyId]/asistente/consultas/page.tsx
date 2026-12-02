import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/** Compatibilidad: la bandeja vive en /f/.../consultas (menú lateral). */
export default function PharmacyAssistantConsultasRedirectPage({
  params,
}: {
  params: { pharmacyId: string };
}) {
  redirect(`/f/${params.pharmacyId}/consultas`);
}
