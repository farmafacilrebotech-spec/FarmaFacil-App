import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  createBrandAction,
  createProviderAction,
  createSubcategoryAction,
  revokeUsageAction,
} from '@/app/(app)/catalogo/consolidacion-acciones';
import {
  listCatalogBrands,
  listCatalogProviders,
  listCatalogTaxonomy,
  listUsageAuthorizations,
  loadEnrichmentBoard,
} from '@/lib/catalog/enrichment-admin';
import { formatSpanishNumber } from '@/lib/catalog/master-format';

export async function EnrichmentPanel({ profileId }: { profileId: string }) {
  const [board, providers, brands, taxonomy, authorizations] = await Promise.all([
    loadEnrichmentBoard(profileId),
    listCatalogProviders(profileId),
    listCatalogBrands(profileId),
    listCatalogTaxonomy(profileId),
    listUsageAuthorizations(profileId),
  ]);

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Gestión del Maestro común. Precio y stock no forman parte de esta ficha.
        Los catálogos de distribuidores y laboratorios se reciben aquí cuando
        lleguen, sin duplicar referencias por Código Nacional.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Proveedores', board.providers],
          ['Marcas', board.brands],
          ['Gamas', board.ranges],
          ['Subcategorías', board.subcategories],
          ['Autorizaciones vigentes', board.activeAuthorizations],
          ['Permisos retirados', board.revokedAuthorizations],
          ['Fotografías', board.media],
          ['Procedencias', board.provenance],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {formatSpanishNumber(Number(value ?? 0))}
            </p>
          </Card>
        ))}
      </div>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Proveedores y laboratorios</h2>
        <form action={createProviderAction} className="grid gap-2 md:grid-cols-4">
          <Input name="name" placeholder="Nombre" required />
          <select name="kind" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value="laboratory">Laboratorio</option>
            <option value="manufacturer">Fabricante</option>
            <option value="distributor">Distribuidor</option>
            <option value="other">Otro</option>
          </select>
          <Input name="sourceCode" placeholder="Origen (opcional)" />
          <Button type="submit">Guardar proveedor</Button>
        </form>
        <ul className="max-h-56 space-y-1 overflow-auto text-sm">
          {providers.slice(0, 40).map((item) => (
            <li key={String(item.id)}>
              {String(item.name)} · {String(item.kind)}
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Marcas y gamas</h2>
        <form action={createBrandAction} className="grid gap-2 md:grid-cols-4">
          <Input name="name" placeholder="Marca" required />
          <Input name="range" placeholder="Gama (opcional)" />
          <select name="providerId" className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value="">Sin laboratorio asociado</option>
            {providers.slice(0, 80).map((item) => (
              <option key={String(item.id)} value={String(item.id)}>
                {String(item.name)}
              </option>
            ))}
          </select>
          <Button type="submit">Guardar marca</Button>
        </form>
        {brands.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay marcas comerciales registradas.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {brands.map((item) => (
              <li key={String(item.id)}>
                {String(item.name)}
                {item.providerName ? ` · ${String(item.providerName)}` : ''}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Categorías y subcategorías</h2>
        <form action={createSubcategoryAction} className="grid gap-2 md:grid-cols-4">
          <select name="categoryId" className="h-10 rounded-md border border-input bg-background px-3 text-sm" required>
            {taxonomy.map((item) => (
              <option key={String(item.id)} value={String(item.id)}>
                {String(item.name)}
              </option>
            ))}
          </select>
          <Input name="name" placeholder="Nueva subcategoría" required />
          <Input name="slug" placeholder="Identificador" />
          <Button type="submit">Guardar subcategoría</Button>
        </form>
        <ul className="max-h-56 space-y-1 overflow-auto text-sm">
          {taxonomy.map((item) => {
            const subs = Array.isArray(item.subcategories) ? item.subcategories : [];
            return (
              <li key={String(item.id)}>
                {String(item.name)}
                {subs.length > 0
                  ? ` · ${subs.map((sub) => String((sub as { name?: string }).name ?? '')).join(', ')}`
                  : ' · sin subcategorías'}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Autorizaciones de uso</h2>
        <p className="text-sm text-muted-foreground">
          Cada permiso tiene vigencia. Al retirarlo, el texto o la imagen dejan de
          considerarse autorizados.
        </p>
        {authorizations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay autorizaciones registradas.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {authorizations.slice(0, 20).map((item) => (
              <li key={String(item.id)} className="flex flex-wrap items-center gap-2">
                <span>
                  {String(item.resourceKind)} · {String(item.rights)} ·{' '}
                  {item.active ? 'vigente' : 'retirada o caducada'}
                </span>
                {item.active ? (
                  <form action={revokeUsageAction}>
                    <input type="hidden" name="authorizationId" value={String(item.id)} />
                    <input type="hidden" name="reason" value="Retirada desde SuperAdmin" />
                    <Button type="submit" variant="outline" size="sm">
                      Retirar permiso
                    </Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
