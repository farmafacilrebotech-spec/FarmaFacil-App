import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  grantUsageAction,
  updateReferenceEnrichmentAction,
} from '@/app/(app)/catalogo/consolidacion-acciones';

export function ReferenceEnrichmentForm({
  refId,
  description,
  synonyms,
  searchTags,
  originSupplier,
}: {
  refId: string;
  description: string;
  synonyms: string;
  searchTags: string;
  originSupplier: string;
}) {
  return (
    <div className="space-y-4">
      <form action={updateReferenceEnrichmentAction} className="space-y-2">
        <input type="hidden" name="refId" value={refId} />
        <label className="block text-sm">
          Descripción comercial
          <textarea
            name="description"
            defaultValue={description}
            className="mt-1 min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        </label>
        <Input name="synonyms" defaultValue={synonyms} placeholder="Sinónimos, separados por coma" />
        <Input name="searchTags" defaultValue={searchTags} placeholder="Etiquetas, separadas por coma" />
        <Input name="originSupplier" defaultValue={originSupplier} placeholder="Proveedor de origen" />
        <Input name="photoUrl" placeholder="URL https de fotografía de esta presentación" />
        <Button type="submit">Guardar ficha sin duplicar</Button>
      </form>
      <form action={grantUsageAction} className="grid gap-2 md:grid-cols-2">
        <input type="hidden" name="refId" value={refId} />
        <select name="resourceKind" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="text">Textos</option>
          <option value="image">Imágenes</option>
        </select>
        <select name="rights" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
          <option value="unreviewed">Pendiente de revisión</option>
          <option value="internal_only_attribution_required">Uso interno con atribución</option>
          <option value="tenant_supplied">Cedido por el titular</option>
          <option value="commercial_cleared">Autorizado para uso comercial</option>
        </select>
        <Input name="validFrom" type="date" />
        <Input name="validUntil" type="date" />
        <Input name="provenance" placeholder="Procedencia del permiso" />
        <Button type="submit">Registrar autorización</Button>
      </form>
    </div>
  );
}
