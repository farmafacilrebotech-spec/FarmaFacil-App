import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { linkPharmacyRefsAction } from '@/app/(app)/catalogo/consolidacion-acciones';
import {
  listLinkPharmacies,
  PHARMACY_AVAILABILITY,
  searchLinkCandidates,
} from '@/lib/catalog/pharmacy-link';
import { formatSpanishNumber } from '@/lib/catalog/master-format';

function text(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export async function PharmacyLinkPanel({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const pharmacyId = text(searchParams?.farmacia);
  const query = text(searchParams?.q);
  const brand = text(searchParams?.marca);
  const laboratory = text(searchParams?.laboratorio);
  const category = text(searchParams?.categoria);
  const provider = text(searchParams?.proveedor);
  const page = Number(text(searchParams?.pagina) || '1');
  const pharmacies = await listLinkPharmacies(profileId);
  const selectedPharmacy = pharmacyId || pharmacies[0]?.id || '';
  const candidates = await searchLinkCandidates(profileId, {
    query,
    brand,
    laboratory,
    category,
    provider,
    page,
  });

  return (
    <div className="space-y-4">
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Vincular referencias a una farmacia</h2>
        <p className="text-sm text-muted-foreground">
          La selección es manual. Precio, stock y disponibilidad pertenecen a cada
          farmacia. Las altas quedan inactivas. Los medicamentos no se incorporan.
        </p>
      </Card>
      <form className="grid gap-2 md:grid-cols-3" action="/catalogo">
        <input type="hidden" name="seccion" value="farmacias" />
        <select
          name="farmacia"
          defaultValue={selectedPharmacy}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          {pharmacies.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <Input name="q" defaultValue={query} placeholder="Nombre o código nacional" />
        <Input name="marca" defaultValue={brand} placeholder="Marca" />
        <Input name="laboratorio" defaultValue={laboratory} placeholder="Laboratorio" />
        <Input name="categoria" defaultValue={category} placeholder="Categoría" />
        <Input name="proveedor" defaultValue={provider} placeholder="Proveedor" />
        <Button type="submit">Buscar referencias</Button>
      </form>
      <p className="text-sm text-muted-foreground">
        {formatSpanishNumber(candidates.total)} referencias vinculables. Los
        medicamentos quedan fuera de esta lista.
      </p>
      <form action={linkPharmacyRefsAction} className="space-y-3">
        <input type="hidden" name="pharmacyId" value={selectedPharmacy} />
        <div className="flex flex-wrap items-center gap-2">
          <select
            name="availability"
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            defaultValue="confirm_with_pharmacy"
          >
            {PHARMACY_AVAILABILITY.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <Button type="submit">Incorporar selección a la farmacia</Button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Elegir</th>
                <th className="px-3 py-2">CN</th>
                <th className="px-3 py-2">Nombre</th>
                <th className="px-3 py-2">Laboratorio</th>
                <th className="px-3 py-2">Tipo</th>
              </tr>
            </thead>
            <tbody>
              {candidates.rows.map((row) => (
                <tr key={String(row.id)} className="border-t border-border">
                  <td className="px-3 py-2">
                    <input type="checkbox" name="refId" value={String(row.id)} />
                  </td>
                  <td className="px-3 py-2">{String(row.cn ?? '')}</td>
                  <td className="px-3 py-2">{String(row.display_name ?? '')}</td>
                  <td className="px-3 py-2">{String(row.laboratory_name ?? 'No informado')}</td>
                  <td className="px-3 py-2">{String(row.regulatory_class ?? '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </form>
    </div>
  );
}
