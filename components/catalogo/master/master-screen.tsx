import Link from 'next/link';

import { TaxonomyAdminPanel } from '@/components/catalogo/taxonomy-admin-panel';
import { ImageStatus } from '@/components/catalogo/master/image-status';
import { CatalogImportWizard } from '@/components/catalogo/master/catalog-import-wizard';
import { SyncButton } from '@/components/catalogo/master/sync-button';
import { SortableHeader, type SortDirection } from '@/components/shared/sortable-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import {
  loadActivity,
  loadGenericTypes,
  loadIndicators,
  loadLaboratories,
  loadSources,
  loadStorage,
  loadSyncStatus,
  searchReferences,
  type MasterIndicators,
} from '@/lib/catalog/master-admin';
import { formatSpanishDate, formatSpanishNumber } from '@/lib/catalog/master-format';
import { labels } from '@/lib/catalog/master-labels';
import { syncBoard } from '@/lib/catalog/sync-policy';
import { listRecentUniversalImports } from '@/lib/catalog/universal-import-store';
import { formatBytes, storageAddsOnce, type StorageBytes } from '@/lib/catalog/storage-measure';
import {
  FF_TAXONOMY_CATEGORIES,
  FF_TAXONOMY_SUBCATEGORIES,
  LEGACY_CATEGORY_ALIASES,
  listCommercialCategories,
} from '@/lib/catalog/taxonomy';

const SECTIONS = [
  ['referencias', 'Referencias comerciales'],
  ['tipos', 'Tipos genéricos'],
  ['taxonomia', 'Taxonomía'],
  ['marcas', 'Marcas y laboratorios'],
  ['fuentes', 'Fuentes de información'],
  ['alertas', 'Alertas e incidencias'],
  ['sincronizacion', 'Importaciones y sincronización'],
] as const;

type Section = (typeof SECTIONS)[number][0];

const PENDING_SOURCES = [
  'Open Beauty Facts',
  'Open Food Facts',
  'AESAN',
  'EUDAMED',
  'Fedefarma',
];

function text(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function numberText(value: number): string {
  return formatSpanishNumber(value);
}

function when(value: unknown, mode: 'date' | 'datetime' = 'datetime'): string {
  return formatSpanishDate(value, mode);
}

const REFERENCE_SORTS = new Set([
  'imagen',
  'cn',
  'ean',
  'nombre',
  'laboratorio',
  'formato',
  'tipo',
  'fuente',
  'autorizacion',
  'comercializacion',
  'publicacion',
  'actualizacion',
]);
const GENERIC_SORTS = new Set(['identificador', 'nombre']);
const LABORATORY_SORTS = new Set(['nombre', 'presentaciones', 'sin_receta', 'con_receta']);
const RUN_SORTS = new Set([
  'proceso',
  'estado',
  'inicio',
  'fin',
  'duracion',
  'procesados',
  'altas',
  'actualizaciones',
  'errores',
]);

function sortChoice(raw: string, allowed: Set<string>, fallback: string): string {
  return allowed.has(raw) ? raw : fallback;
}

function sortSense(raw: string, fallback: SortDirection): SortDirection {
  return raw === 'asc' || raw === 'desc' ? raw : fallback;
}

function sortHref(base: URLSearchParams, column: string, direction: SortDirection): string {
  const next = new URLSearchParams(base);
  next.set('orden', column);
  next.set('sentido', direction);
  next.delete('pagina');
  return `/catalogo?${next.toString()}`;
}

function shown(value: unknown): string {
  const clean = String(value ?? '').trim();
  return clean || 'No informado';
}

function lapse(start: unknown, end: unknown): string {
  if (!start || !end) return 'En curso';
  const ms = new Date(String(end)).getTime() - new Date(String(start)).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'No informada';
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds} s`;
}

function checkpointLabel(run: Record<string, unknown>): string {
  const checkpoint = asRecord(run.checkpoint);
  const fetched = checkpoint.fetched ?? checkpoint.seen;
  const expected = checkpoint.expected;
  const date = checkpoint.queryDate ?? run.queryDate;
  const progress =
    fetched != null && expected != null && Number(expected) > 0
      ? `${numberText(Number(fetched))} de ${numberText(Number(expected))}`
      : '';
  const consulted = date ? `consulta ${shown(date)}` : '';
  return [progress, consulted].filter(Boolean).join(', ') || 'No informado';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
}

export async function MasterScreen({
  searchParams,
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') return null;
  const profileId = access.staff.profile_id;
  const requested = text(searchParams?.seccion);
  const section: Section = SECTIONS.some((item) => item[0] === requested)
    ? (requested as Section)
    : 'referencias';

  return (
    <div className="space-y-6">
      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Secciones del maestro">
        {SECTIONS.map(([id, label]) => (
          <Link
            key={id}
            href={`/catalogo?seccion=${id}`}
            className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
              section === id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-foreground'
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {section === 'referencias' ? (
        <ReferencesSection profileId={profileId} searchParams={searchParams} />
      ) : null}
      {section === 'tipos' ? (
        <GenericSection profileId={profileId} searchParams={searchParams} />
      ) : null}
      {section === 'taxonomia' ? <TaxonomySection /> : null}
      {section === 'marcas' ? (
        <BrandsSection profileId={profileId} searchParams={searchParams} />
      ) : null}
      {section === 'fuentes' ? <SourcesSection profileId={profileId} /> : null}
      {section === 'alertas' ? <AlertsSection profileId={profileId} /> : null}
      {section === 'sincronizacion' ? (
        <SyncSection profileId={profileId} searchParams={searchParams} />
      ) : null}
    </div>
  );
}

function IndicatorGroup({
  title,
  items,
}: {
  title: string;
  items: Array<[string, number]>;
}) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2">
      <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
      <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{numberText(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Indicators({ data }: { data: MasterIndicators }) {
  return (
    <div className="space-y-2">
      <Link
        href="/catalogo?seccion=referencias&tipo=OTC&autorizacion=authorized&comercializacion=commercialized"
        className="flex items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span className="text-sm font-medium">
          Presentaciones sin receta, autorizadas y comercializadas
        </span>
        <span className="text-right text-lg font-semibold tabular-nums">
          {numberText(data.otcAuthorizedCommercialized)}
        </span>
      </Link>
      <div className="grid gap-2 md:grid-cols-3">
        <IndicatorGroup
          title="Medicamentos"
          items={[
            ['Medicamentos', data.medicines],
            ['Sin receta', data.medicinesOtc],
            ['Con receta', data.medicinesPrescription],
          ]}
        />
        <IndicatorGroup
          title="Presentaciones"
          items={[
            ['Referencias', data.commercialRefs],
            ['Sin receta', data.otcPresentations],
            ['Con receta', data.prescriptionPresentations],
            ['Parafarmacia', data.parapharmacy],
            ['Sin clasificar', data.unclassified],
            ['Efectos y accesorios', data.snsAccessories],
            ['Comercializadas', data.commercialized],
            ['No comercializadas', data.notCommercialized],
            ['Suspendidas', data.suspended],
            ['Revocadas', data.revoked],
          ]}
        />
        <IndicatorGroup
          title="Fotografías y suministro"
          items={[
            ['Con fotografía', data.withPhoto],
            ['Sin fotografía', data.withoutPhoto],
            ['Fotos publicables', data.photosAuthorized],
            ['Avisos de suministro', data.activeSupply],
            ['Tipos genéricos', data.genericTypes],
          ]}
        />
      </div>
    </div>
  );
}

async function ReferencesSection({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const filters = {
    query: text(searchParams?.q),
    productType: text(searchParams?.tipo),
    authorization: text(searchParams?.autorizacion),
    commercialization: text(searchParams?.comercializacion),
    photo: text(searchParams?.foto),
    supply: text(searchParams?.suministro),
    validation: text(searchParams?.validacion),
    family: text(searchParams?.familia),
    subfamily: text(searchParams?.subfamilia),
    page: Number(text(searchParams?.pagina) || '1'),
    pageSize: Number(text(searchParams?.tamano) || '25'),
    sort: sortChoice(text(searchParams?.orden), REFERENCE_SORTS, 'actualizacion'),
    direction: sortSense(text(searchParams?.sentido), 'desc'),
  };
  const [indicators, page] = await Promise.all([
    loadIndicators(profileId),
    searchReferences(profileId, filters),
  ]);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({
    seccion: 'referencias',
    q: filters.query,
    tipo: filters.productType,
    autorizacion: filters.authorization,
    comercializacion: filters.commercialization,
    foto: filters.photo,
    suministro: filters.supply,
    validacion: filters.validation,
    familia: filters.family,
    subfamilia: filters.subfamily,
    tamano: String(page.pageSize),
    orden: filters.sort,
    sentido: filters.direction,
  })) {
    if (value) params.set(key, value);
  }
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const backParams = new URLSearchParams(params);
  if (page.page > 1) backParams.set('pagina', String(page.page));
  const back = backParams.toString();

  return (
    <div className="space-y-4">
      <Indicators data={indicators} />
      <p className="text-sm text-muted-foreground">
        Los medicamentos, las presentaciones y los tipos genéricos se cuentan por separado.
        {indicators.duplicateCn === 0
          ? ' No hay códigos nacionales repetidos.'
          : ` Hay ${numberText(indicators.duplicateCn)} códigos nacionales repetidos.`}
        {indicators.published === 0
          ? ' Ninguna referencia está publicada.'
          : ' Hay referencias fuera del uso interno.'}
        {indicators.snsAccessories > 0
          ? ` ${numberText(indicators.commercialRefs)} son presentaciones CIMA. ${numberText(indicators.snsAccessories)} son efectos y accesorios del nomenclátor, identificados y sin publicar.`
          : ''}
      </p>
      <Card className="p-4">
        <form
          key={[
            filters.query,
            filters.productType,
            filters.authorization,
            filters.commercialization,
            filters.photo,
            filters.supply,
            filters.validation,
            filters.family,
            filters.subfamily,
            String(page.pageSize),
          ].join('|')}
          className="grid gap-3 md:grid-cols-4"
          action="/catalogo"
        >
          <input type="hidden" name="seccion" value="referencias" />
          <input type="hidden" name="orden" value={filters.sort} />
          <input type="hidden" name="sentido" value={filters.direction} />
          <label className="space-y-1 text-sm md:col-span-2">
            <span className="text-muted-foreground">Buscar</span>
            <Input
              name="q"
              defaultValue={filters.query}
              placeholder="Código, nombre, laboratorio o principio activo"
            />
          </label>
          <SelectField label="Tipo" name="tipo" value={filters.productType} options={[
            ['', 'Todos'],
            ['PARAPHARMACY', 'Parafarmacia'],
            ['OTC', 'Sin receta'],
            ['PRESCRIPTION', 'Con receta'],
            ['UNKNOWN', 'Pendiente de clasificación'],
            ['SNS_ACCESSORY', 'Efecto y accesorio'],
          ]} />
          <SelectField label="Autorización" name="autorizacion" value={filters.authorization} options={[
            ['', 'Todas'],
            ['authorized', 'Autorizado'],
            ['suspended', 'Suspendido'],
            ['revoked', 'Revocado'],
          ]} />
          <SelectField label="Comercialización" name="comercializacion" value={filters.commercialization} options={[
            ['', 'Todas'],
            ['commercialized', 'Comercializado'],
            ['not_commercialized', 'No comercializado'],
          ]} />
          <SelectField label="Fotografía" name="foto" value={filters.photo} options={[
            ['', 'Todas'],
            ['with', 'Con fotografía'],
            ['without', 'Sin fotografía'],
          ]} />
          <SelectField label="Suministro" name="suministro" value={filters.supply} options={[
            ['', 'Todos'],
            ['with', 'Con incidencia activa'],
          ]} />
          <SelectField label="Validación" name="validacion" value={filters.validation} options={[
            ['', 'Todas'],
            ['pending', 'Pendiente'],
            ['confirmed', 'Validado'],
            ['conflict', 'Con conflicto'],
          ]} />
          <SelectField label="Familia" name="familia" value={filters.family} options={[
            ['', 'Todas'],
            ...listCommercialCategories().map((item) => [item.name, item.name] as [string, string]),
          ]} />
          <SelectField label="Subfamilia" name="subfamilia" value={filters.subfamily} options={[
            ['', 'Todas'],
            ...FF_TAXONOMY_SUBCATEGORIES.map((item) => [item.name, item.name] as [string, string]),
          ]} />
          <SelectField label="Por página" name="tamano" value={String(page.pageSize)} options={[
            ['25', '25'],
            ['50', '50'],
            ['100', '100'],
          ]} />
          <div className="flex items-end gap-2">
            <Button type="submit">Aplicar filtros</Button>
            <Button type="button" variant="outline" asChild>
              <Link href="/catalogo?seccion=referencias">Limpiar filtros</Link>
            </Button>
          </div>
        </form>
      </Card>
      <p className="text-sm text-muted-foreground">
        {numberText(page.total)} referencias. Página {numberText(page.page)} de {numberText(pages)}.
      </p>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              {(
                [
                  ['imagen', 'Imagen'],
                  ['cn', 'Código nacional'],
                  ['ean', 'EAN'],
                  ['nombre', 'Nombre'],
                  ['laboratorio', 'Laboratorio'],
                  ['formato', 'Formato'],
                  ['tipo', 'Tipo'],
                  ['fuente', 'Fuente'],
                  ['autorizacion', 'Autorización'],
                  ['comercializacion', 'Comercialización'],
                  ['publicacion', 'Publicación'],
                  ['actualizacion', 'Actualización'],
                ] as const
              ).map(([column, label]) => (
                <SortableHeader
                  key={column}
                  label={label}
                  column={column}
                  activeColumn={filters.sort}
                  direction={filters.direction}
                  hrefFor={(nextColumn, nextDirection) => sortHref(params, nextColumn, nextDirection)}
                />
              ))}
              <th className="px-3 py-2 font-medium">Ficha</th>
            </tr>
          </thead>
          <tbody>
            {page.rows.length === 0 ? (
              <tr>
                <td colSpan={13} className="px-3 py-8 text-center text-muted-foreground">
                  Ninguna referencia coincide con estos filtros.
                </td>
              </tr>
            ) : (
              page.rows.map((row) => (
                <tr key={row.id} className="border-t border-border align-top">
                  <td className="px-3 py-2">
                    <ImageStatus hasPhoto={row.hasPhoto} photoAuthorized={row.photoAuthorized} />
                  </td>
                  <td className="px-3 py-2 tabular-nums">{shown(row.cn)}</td>
                  <td className="px-3 py-2 tabular-nums">{shown(row.barcode)}</td>
                  <td className="px-3 py-2">{row.name}</td>
                  <td className="px-3 py-2">{shown(row.laboratory)}</td>
                  <td className="px-3 py-2">{shown(row.format)}</td>
                  <td className="px-3 py-2">{labels.productType(row.productType)}</td>
                  <td className="px-3 py-2">{shown(row.source)}</td>
                  <td className="px-3 py-2">{labels.authorization(row.authorization)}</td>
                  <td className="px-3 py-2">{labels.commercialization(row.commercialization)}</td>
                  <td className="px-3 py-2">{labels.publication(row.publication)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{when(row.updatedAt, 'datetime')}</td>
                  <td className="px-3 py-2">
                    <Link
                      className="text-primary underline underline-offset-2"
                      href={`/catalogo/referencias/${row.id}?volver=${encodeURIComponent(back)}`}
                    >
                      Ver ficha
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        {page.page > 1 ? (
          <Button variant="outline" asChild>
            <Link href={pageHref(params, page.page - 1)}>Anterior</Link>
          </Button>
        ) : null}
        {page.page < pages ? (
          <Button variant="outline" asChild>
            <Link href={pageHref(params, page.page + 1)}>Siguiente</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function pageHref(params: URLSearchParams, page: number): string {
  const next = new URLSearchParams(params);
  next.set('pagina', String(page));
  return `/catalogo?${next.toString()}`;
}

function SelectField({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value: string;
  options: Array<[string, string]>;
}) {
  return (
    <label className="space-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <select
        name={name}
        defaultValue={value}
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={`${name}-${optionValue}`} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}

async function GenericSection({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const query = text(searchParams?.q);
  const sort = sortChoice(text(searchParams?.orden), GENERIC_SORTS, 'nombre');
  const direction = sortSense(text(searchParams?.sentido), 'asc');
  const types = await loadGenericTypes(profileId);
  const needle = query.trim().toLowerCase();
  const visible = types.filter(
    (item) =>
      !needle ||
      item.id.toLowerCase().includes(needle) ||
      item.name.toLowerCase().includes(needle)
  );
  const rows = [...visible].sort((left, right) => {
    const leftValue = sort === 'identificador' ? left.id : left.name;
    const rightValue = sort === 'identificador' ? right.id : right.name;
    const compared = leftValue.localeCompare(rightValue, 'es', { sensitivity: 'base', numeric: true });
    if (compared !== 0) return direction === 'asc' ? compared : -compared;
    return left.id.localeCompare(right.id, 'es', { numeric: true });
  });
  const params = new URLSearchParams({ seccion: 'tipos', orden: sort, sentido: direction });
  if (query) params.set('q', query);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {numberText(types.length)} tipos genéricos. No son presentaciones comerciales ni medicamentos.
        En esta base de pruebas no hay farmacias a las que proyectarlos.
      </p>
      <form className="flex gap-2" action="/catalogo">
        <input type="hidden" name="seccion" value="tipos" />
        <input type="hidden" name="orden" value={sort} />
        <input type="hidden" name="sentido" value={direction} />
        <Input name="q" defaultValue={query} placeholder="Buscar tipo genérico" />
        <Button type="submit">Buscar</Button>
      </form>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <SortableHeader
                label="Identificador"
                column="identificador"
                activeColumn={sort}
                direction={direction}
                hrefFor={(column, nextDirection) => sortHref(params, column, nextDirection)}
              />
              <SortableHeader
                label="Nombre"
                column="nombre"
                activeColumn={sort}
                direction={direction}
                hrefFor={(column, nextDirection) => sortHref(params, column, nextDirection)}
              />
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <tr key={item.id} className="border-t border-border">
                <td className="px-3 py-2">{item.id}</td>
                <td className="px-3 py-2">{item.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TaxonomySection() {
  const commercial = listCommercialCategories();
  const internal = FF_TAXONOMY_CATEGORIES.filter((item) => !item.isCommercial);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Familias y subfamilias del catálogo. Las presentaciones de la fuente oficial todavía no
        están vinculadas a una familia.
      </p>
      <TaxonomyAdminPanel
        commercial={commercial}
        internal={internal}
        legacyAliases={Object.entries(LEGACY_CATEGORY_ALIASES).map(([legacy, slug]) => ({
          legacy,
          slug,
        }))}
      />
    </div>
  );
}

async function BrandsSection({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const query = text(searchParams?.q);
  const page = Number(text(searchParams?.pagina) || '1');
  const sort = sortChoice(text(searchParams?.orden), LABORATORY_SORTS, 'presentaciones');
  const direction = sortSense(text(searchParams?.sentido), 'desc');
  const result = asRecord(await loadLaboratories(profileId, query, page, sort, direction));
  const rows = asArray(result.rows);
  const total = Number(result.total ?? 0);
  const current = Number(result.page ?? 1);
  const pages = Math.max(1, Math.ceil(total / Number(result.pageSize ?? 50)));
  const params = new URLSearchParams({ seccion: 'marcas', orden: sort, sentido: direction });
  if (query) params.set('q', query);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {numberText(total)} laboratorios que ya figuran en las presentaciones. No se crean marcas nuevas.
      </p>
      <form className="flex gap-2" action="/catalogo">
        <input type="hidden" name="seccion" value="marcas" />
        <input type="hidden" name="orden" value={sort} />
        <input type="hidden" name="sentido" value={direction} />
        <Input name="q" defaultValue={query} placeholder="Buscar laboratorio" />
        <Button type="submit">Buscar</Button>
      </form>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <SortableHeader
                label="Laboratorio"
                column="nombre"
                activeColumn={sort}
                direction={direction}
                hrefFor={(column, nextDirection) => sortHref(params, column, nextDirection)}
              />
              <SortableHeader
                label="Presentaciones"
                column="presentaciones"
                numeric
                activeColumn={sort}
                direction={direction}
                hrefFor={(column, nextDirection) => sortHref(params, column, nextDirection)}
              />
              <SortableHeader
                label="Sin receta"
                column="sin_receta"
                numeric
                activeColumn={sort}
                direction={direction}
                hrefFor={(column, nextDirection) => sortHref(params, column, nextDirection)}
              />
              <SortableHeader
                label="Con receta"
                column="con_receta"
                numeric
                activeColumn={sort}
                direction={direction}
                hrefFor={(column, nextDirection) => sortHref(params, column, nextDirection)}
              />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row.name)} className="border-t border-border">
                <td className="px-3 py-2">{shown(row.name)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{numberText(Number(row.presentations ?? 0))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{numberText(Number(row.otc ?? 0))}</td>
                <td className="px-3 py-2 text-right tabular-nums">{numberText(Number(row.prescription ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        {current > 1 ? (
          <Button variant="outline" asChild>
            <Link href={pageHref(params, current - 1)}>Anterior</Link>
          </Button>
        ) : null}
        {current < pages ? (
          <Button variant="outline" asChild>
            <Link href={pageHref(params, current + 1)}>Siguiente</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function sourceState(code: unknown, references: unknown): string {
  if ((code === 'cima' || code === 'nomenclator_sns') && Number(references) > 0) return 'Incorporada';
  return 'Pendiente de integración';
}

function rightsLabel(value: unknown): string {
  if (value === 'internal_only_attribution_required') return 'Uso interno, pendiente de revisión de derechos';
  if (value === 'tenant_owned') return 'Datos propios de la farmacia';
  if (value === 'tenant_supplied') return 'Aportados por la farmacia';
  return 'Sin revisión';
}

async function SourcesSection({ profileId }: { profileId: string }) {
  const sources = asArray(await loadSources(profileId));
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {sources.map((source) => (
        <Card key={String(source.code)} className="space-y-1 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">{shown(source.name)}</h2>
            <Badge variant="outline">{sourceState(source.code, source.references)}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{rightsLabel(source.rights)}</p>
          <p className="text-sm text-muted-foreground">
            {numberText(Number(source.references ?? 0))} presentaciones asociadas
          </p>
        </Card>
      ))}
      {PENDING_SOURCES.map((name) => (
        <Card key={name} className="space-y-1 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">{name}</h2>
            <Badge variant="outline">Pendiente de integración</Badge>
          </div>
          <p className="text-sm text-muted-foreground">Sin conexión y sin datos cargados.</p>
        </Card>
      ))}
    </div>
  );
}

async function AlertsSection({ profileId }: { profileId: string }) {
  const activity = asRecord(await loadActivity(profileId));
  const alerts = asArray(activity.recentAlerts);
  const supply = asArray(activity.activeSupply);
  const incidents = asArray(activity.incidents);
  const byKind = asRecord(activity.alertsByKind);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {Object.entries(byKind).map(([kind, total]) => (
          <Badge key={kind} variant="outline">
            {labels.alert(kind)}: {numberText(Number(total))}
          </Badge>
        ))}
        <Badge variant="outline">
          Conflictos abiertos: {numberText(Number(activity.openConflicts ?? 0))}
        </Badge>
        <Badge variant="outline">
          Incidencias abiertas: {numberText(Number(activity.openIncidents ?? 0))}
        </Badge>
      </div>
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Cambios recientes</h2>
        {alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay cambios registrados.</p>
        ) : (
          alerts.map((alert, index) => (
            <p key={`${String(alert.createdAt)}-${index}`} className="text-sm">
              <span className="text-muted-foreground">{when(alert.createdAt)}. </span>
              {labels.alert(String(alert.kind))}. {shown(alert.summary)}
            </p>
          ))
        )}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Problemas de suministro activos</h2>
        <p className="text-sm text-muted-foreground">
          Un aviso oficial no es el stock de una farmacia.
        </p>
        {supply.map((item, index) => (
          <p key={`${String(item.cn)}-${index}`} className="text-sm">
            Código {shown(item.cn)}. {shown(item.note)} Inicio {when(item.startedOn, 'date')}. Fin previsto{' '}
            {when(item.expectedEndOn, 'date')}.
          </p>
        ))}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Incidencias pendientes</h2>
        {incidents.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay incidencias abiertas.</p>
        ) : (
          incidents.map((item, index) => (
            <p key={`${String(item.key)}-${index}`} className="text-sm">
              {shown(item.kind)}. Referencia {shown(item.key)}. {when(item.openedAt)}.
            </p>
          ))
        )}
      </Card>
    </div>
  );
}

function runProcess(run: Record<string, unknown>): string {
  if (run.job === 'incremental') return 'Cambios diarios';
  if (run.job === 'supply') return 'Problemas de suministro';
  if (run.job === 'reconcile') return 'Reconciliación';
  return 'Ejecución';
}

function runStatusLabel(run: Record<string, unknown>): string {
  if (run.status === 'completed') return 'Completada';
  if (run.status === 'running') return 'En curso';
  if (run.status === 'failed') return 'Con errores';
  if (run.status === 'interrupted') return 'Interrumpida';
  return 'Registrada';
}

function optionalNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sortRuns(
  runs: Record<string, unknown>[],
  column: string,
  direction: SortDirection
): Record<string, unknown>[] {
  const numeric = new Set(['duracion', 'procesados', 'altas', 'actualizaciones', 'errores']);
  const valueOf = (run: Record<string, unknown>): string | number | null => {
    const stats = asRecord(run.stats);
    if (column === 'proceso') return runProcess(run);
    if (column === 'estado') return runStatusLabel(run);
    if (column === 'inicio') return run.startedAt ? String(run.startedAt) : null;
    if (column === 'fin') return run.finishedAt ? String(run.finishedAt) : null;
    if (column === 'duracion') {
      if (!run.startedAt || !run.finishedAt) return null;
      const ms = new Date(String(run.finishedAt)).getTime() - new Date(String(run.startedAt)).getTime();
      return Number.isFinite(ms) && ms >= 0 ? ms : null;
    }
    if (column === 'procesados') return optionalNumber(stats.events ?? stats.seen ?? stats.fetched ?? 0);
    if (column === 'altas') return optionalNumber(stats.medicineInserted ?? stats.refInserted ?? 0);
    if (column === 'actualizaciones') return optionalNumber(stats.medicineUpdated ?? stats.refUpdated ?? 0);
    if (column === 'errores') return optionalNumber(stats.errors ?? 0);
    return null;
  };
  return [...runs].sort((left, right) => {
    const leftValue = valueOf(left);
    const rightValue = valueOf(right);
    if (leftValue == null && rightValue == null) {
      return String(left.id ?? '').localeCompare(String(right.id ?? ''));
    }
    if (leftValue == null) return 1;
    if (rightValue == null) return -1;
    const compared = numeric.has(column)
      ? Number(leftValue) - Number(rightValue)
      : String(leftValue).localeCompare(String(rightValue), 'es', { sensitivity: 'base', numeric: true });
    if (compared !== 0) return direction === 'asc' ? compared : -compared;
    return String(left.id ?? '').localeCompare(String(right.id ?? ''));
  });
}

async function SyncSection({
  profileId,
  searchParams,
}: {
  profileId: string;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const [status, storage] = await Promise.all([
    loadSyncStatus(profileId),
    loadStorage(profileId),
  ]);
  const schedules = asArray(status.schedules);
  const state = asArray(status.state);
  const runs = sortRuns(
    asArray(status.recentRuns),
    sortChoice(text(searchParams?.orden), RUN_SORTS, 'inicio'),
    sortSense(text(searchParams?.sentido), 'desc')
  );
  const runSort = sortChoice(text(searchParams?.orden), RUN_SORTS, 'inicio');
  const runDirection = sortSense(text(searchParams?.sentido), 'desc');
  const runParams = new URLSearchParams({
    seccion: 'sincronizacion',
    orden: runSort,
    sentido: runDirection,
  });
  const openRuns = asArray(status.openRuns);
  const catalogImports = await listRecentUniversalImports(profileId);
  const assistant = text(searchParams?.asistente) === 'importar';
  const board = syncBoard(
    new Date(),
    schedules.map((item) => ({
      source_code: String(item.source_code ?? 'cima'),
      job_kind: String(item.job_kind ?? 'incremental') as 'incremental' | 'supply' | 'reconcile',
      timezone: String(item.timezone ?? 'Europe/Madrid'),
      local_times: Array.isArray(item.local_times) ? item.local_times.map(String) : [],
      weekdays: Array.isArray(item.weekdays) ? item.weekdays.map(Number) : null,
      enabled: item.enabled === true,
    }))
  );
  const measured: StorageBytes = {
    databaseBytes: Number(storage.databaseBytes),
    heapBytes: Number(storage.heapBytes),
    auxiliaryBytes: Number(storage.auxiliaryBytes),
    indexBytes: Number(storage.indexBytes),
    catalogBytes: Number(storage.catalogBytes),
  };
  const measurement = storageAddsOnce(measured);
  return (
    <div className="space-y-4">
      <CatalogImportWizard active={assistant} />
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium">Sincronización manual</h2>
            <p className="text-sm text-muted-foreground">
              Las programaciones automáticas siguen desactivadas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <SyncButton disabled={openRuns.length > 0} />
            <Button asChild variant="outline">
              <Link href="/catalogo?seccion=sincronizacion&asistente=importar">Importar catálogo</Link>
            </Button>
          </div>
        </div>
        {openRuns.length > 0 ? (
          <p className="text-sm">Hay una sincronización en curso.</p>
        ) : (
          <p className="text-sm text-muted-foreground">No hay ninguna ejecución en curso.</p>
        )}
      </Card>
      <div className="grid gap-3 md:grid-cols-3">
        {board.map((item) => {
          const current = state.find((row) => row.job_kind === item.job);
          const title =
            item.job === 'incremental'
              ? 'Cambios diarios'
              : item.job === 'supply'
                ? 'Problemas de suministro'
                : 'Reconciliación';
          return (
            <Card key={`${item.job}-${item.nextAt}`} className="space-y-1 p-4 text-sm">
              <h2 className="font-medium">{title}</h2>
              <p>Última correcta: {when(current?.last_success_at)}</p>
              <p>Último intento: {when(current?.last_attempt_at)}</p>
              <p>{item.enabled ? `Próxima ejecución: ${when(item.nextAt)}` : 'Programación desactivada'}</p>
            </Card>
          );
        })}
      </div>
      <Card className="space-y-2 p-4 text-sm">
        <h2 className="font-medium">Almacenamiento</h2>
        {measurement ? (
          <p>La medición no es coherente y no se muestra.</p>
        ) : (
          <>
            <p>Base de datos: {formatBytes(measured.databaseBytes)}.</p>
            <p>Cuerpo de las tablas: {formatBytes(measured.heapBytes)}.</p>
            <p>Almacenamiento auxiliar: {formatBytes(measured.auxiliaryBytes)}.</p>
            <p>Índices: {formatBytes(measured.indexBytes)}.</p>
            <p>Catálogo, sumado una sola vez: {formatBytes(measured.catalogBytes)}.</p>
            <p className="text-muted-foreground">
              Los índices y el almacenamiento auxiliar no se cuentan otra vez. El catálogo cabe
              dentro de la base. Hay {numberText(Number(storage.payloadCount))} respuestas
              guardadas y {numberText(Number(storage.duplicatePayloads))} duplicados.
            </p>
          </>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Importaciones de catálogo</h2>
        {catalogImports.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay importaciones de catálogo en esta base.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Fuente</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                  <th className="px-3 py-2 font-medium">Archivo</th>
                  <th className="px-3 py-2 font-medium">Autor</th>
                  <th className="px-3 py-2 font-medium">Fecha</th>
                </tr>
              </thead>
              <tbody>
                {catalogImports.map((item) => (
                  <tr key={item.id} className="border-t border-border">
                    <td className="px-3 py-2">{item.sourceName}</td>
                    <td className="px-3 py-2">
                      {item.status === 'confirmed'
                        ? 'Confirmada'
                        : item.status === 'cancelled'
                          ? 'Cancelada'
                          : 'Pendiente de confirmación'}
                    </td>
                    <td className="px-3 py-2">{item.fileName}</td>
                    <td className="px-3 py-2">{item.actorName}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{when(item.confirmedAt ?? item.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Historial de ejecuciones</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                {(
                  [
                    ['proceso', 'Proceso', false],
                    ['estado', 'Estado', false],
                    ['inicio', 'Inicio', false],
                    ['fin', 'Fin', false],
                    ['duracion', 'Duración', true],
                    ['procesados', 'Procesados', true],
                    ['altas', 'Altas', true],
                    ['actualizaciones', 'Actualizaciones', true],
                    ['errores', 'Errores', true],
                  ] as const
                ).map(([column, label, numeric]) => (
                  <SortableHeader
                    key={column}
                    label={label}
                    column={column}
                    numeric={numeric}
                    activeColumn={runSort}
                    direction={runDirection}
                    hrefFor={(nextColumn, nextDirection) => sortHref(runParams, nextColumn, nextDirection)}
                  />
                ))}
                <th className="px-3 py-2 font-medium">Checkpoint</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => {
                const stats = asRecord(run.stats);
                const errors = Number(stats.errors ?? 0);
                return (
                  <tr key={String(run.id)} className="border-t border-border">
                    <td className="px-3 py-2">
                      {run.job === 'incremental'
                        ? 'Cambios diarios'
                        : run.job === 'supply'
                          ? 'Problemas de suministro'
                          : run.job === 'reconcile'
                            ? 'Reconciliación'
                            : 'Ejecución'}
                    </td>
                    <td className="px-3 py-2">
                      {run.status === 'completed'
                        ? 'Completada'
                        : run.status === 'running'
                          ? 'En curso'
                          : run.status === 'failed'
                            ? 'Con errores'
                            : run.status === 'interrupted'
                              ? 'Interrumpida'
                              : 'Registrada'}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{when(run.startedAt, 'datetime')}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{when(run.finishedAt, 'datetime')}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{lapse(run.startedAt, run.finishedAt)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberText(Number(stats.events ?? stats.seen ?? stats.fetched ?? 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberText(Number(stats.medicineInserted ?? stats.refInserted ?? 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{numberText(Number(stats.medicineUpdated ?? stats.refUpdated ?? 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{run.lastError ? shown(run.lastError) : errors > 0 ? numberText(errors) : '0'}</td>
                    <td className="px-3 py-2">{checkpointLabel(run)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
