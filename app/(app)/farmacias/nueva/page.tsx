import { NewPharmacyForm } from '@/components/pharmacies/new-pharmacy-form';

export const dynamic = 'force-dynamic';

/**
 * Alta SuperAdmin: Registrada (sin contratación) o preparación Piloto.
 * Sin trial legacy 30d ni activación automática.
 */
export default function NewPharmacyPage() {
  return <NewPharmacyForm />;
}
