import { PharmaciesScreen } from '@/components/pharmacies/pharmacies-screen';
import { listPharmacies } from '@/lib/pharmacies/queries';

export const dynamic = 'force-dynamic';

export default async function FarmaciasPage() {
  const pharmacies = await listPharmacies();
  return <PharmaciesScreen pharmacies={pharmacies} />;
}
