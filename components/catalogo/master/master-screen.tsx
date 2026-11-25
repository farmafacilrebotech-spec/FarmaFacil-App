import Link from 'next/link';

import { TaxonomyAdminPanel } from '@/components/catalogo/taxonomy-admin-panel';
import { ImageStatus } from '@/components/catalogo/master/image-status';
import { SyncButton } from '@/components/catalogo/master/sync-button';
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
import { labels } from '@/lib/catalog/master-labels';
import { syncBoard } from '@/lib/catalog/sync-policy';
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
  return new Intl.NumberFormat('es-ES').format(value);
}

function when(value: unknown): string {
  if (!value) return 'No informada';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return 'No informada';
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Madrid',
  }).format(date);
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
      {section === 'tipos' ? <GenericSection profileId={profileId} query={text(searchParams?.q)} /> : null}
      {section === 'taxonomia' ? <TaxonomySection /> : null}
      {section === 'marcas' ? (
        <BrandsSection
          profileId={profileId}
          query={text(searchParams?.q)}
          page={Number(text(searchParams?.pagina) || '1')}
        />
      ) : null}
      {section === 'fuentes' ? <SourcesSection profileId={profileId} /> : null}
      {section === 'alertas' ? <AlertsSection profileId={profileId} /> : null}
      {section === 'sincronizacion' ? <SyncSection profileId={profileId} /> : null}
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
    <Card className="p-4">
      <h2 className="text-sm font-medium text-foreground">{title}</h2>
      <dl className="mt-3 space-y-2">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums text-foreground">{numberText(value)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function Indicators({ data }: { data: MasterIndicators }) {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <IndicatorGroup
        title="Medicamentos"
        items={[
          ['Medicamentos', data.medicines],
          ['Sin receta', data.medicinesOtc],
          ['Con receta', data.medicinesPrescription],
        ]}
      />
      <IndicatorGroup
        title="Presentaciones comerciales"
        items={[
          ['Referencias comerciales', data.commercialRefs],
          ['Sin receta', data.otcPresentations],
          ['Con receta', data.prescriptionPresentations],
          ['Parafarmacia', data.parapharmacy],
          ['Pendientes de clasificación', data.unclassified],
          ['Comercializadas', data.commercialized],
          ['No comercializadas', data.notCommercialized],
          ['Suspendidas', data.suspended],
          ['Revocadas', data.revoked],
        ]}
      />
      <IndicatorGroup
        title="Fotografías, suministro y tipos"
        items={[
          ['Con fotografía disponible', data.withPhoto],
          ['Sin fotografía', data.withoutPhoto],
          ['Fotografías autorizadas para publicación', data.photosAuthorized],
          ['Avisos activos de suministro', data.activeSupply],
          ['Tipos genéricos', data.genericTypes],
        ]}
      />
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
  })) {
    if (value) params.set(key, value);
  }
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const back = params.toString();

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
      </p>
      <Card className="p-4">
        <form className="grid gap-3 md:grid-cols-4" action="/catalogo">
          <input type="hidden" name="seccion" value="referencias" />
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
              {['Imagen', 'Código nacional', 'EAN', 'Nombre', 'Laboratorio', 'Formato', 'Tipo', 'Fuente', 'Autorización', 'Comercialización', 'Publicación', 'Actualización', ''].map((heading) => (
                <th key={heading} className="px-3 py-2 font-medium">{heading || 'Ficha'}</th>
              ))}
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
                  <td className="px-3 py-2 whitespace-nowrap">{when(row.updatedAt)}</td>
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

async function GenericSection({ profileId, query }: { profileId: string; query: string }) {
  const types = await loadGenericTypes(profileId);
  const needle = query.trim().toLowerCase();
  const visible = types.filter(
    (item) =>
      !needle ||
      item.id.toLowerCase().includes(needle) ||
      item.name.toLowerCase().includes(needle)
  );
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {numberText(types.length)} tipos genéricos. No son presentaciones comerciales ni medicamentos.
        En esta base de pruebas no hay farmacias a las que proyectarlos.
      </p>
      <form className="flex gap-2" action="/catalogo">
        <input type="hidden" name="seccion" value="tipos" />
        <Input name="q" defaultValue={query} placeholder="Buscar tipo genérico" />
        <Button type="submit">Buscar</Button>
      </form>
      <div className="grid gap-2 sm:grid-cols-2">
        {visible.map((item) => (
          <Card key={item.id} className="flex items-center justify-between p-3">
            <span className="font-medium">{item.name}</span>
            <Badge variant="outline">{item.id}</Badge>
          </Card>
        ))}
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
  query,
  page,
}: {
  profileId: string;
  query: string;
  page: number;
}) {
  const result = asRecord(await loadLaboratories(profileId, query, page));
  const rows = asArray(result.rows);
  const total = Number(result.total ?? 0);
  const current = Number(result.page ?? 1);
  const pages = Math.max(1, Math.ceil(total / Number(result.pageSize ?? 50)));
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Laboratorios que ya figuran en las presentaciones. No se crean marcas nuevas.
      </p>
      <form className="flex gap-2" action="/catalogo">
        <input type="hidden" name="seccion" value="marcas" />
        <Input name="q" defaultValue={query} placeholder="Buscar laboratorio" />
        <Button type="submit">Buscar</Button>
      </form>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Laboratorio</th>
              <th className="px-3 py-2 font-medium">Presentaciones</th>
              <th className="px-3 py-2 font-medium">Sin receta</th>
              <th className="px-3 py-2 font-medium">Con receta</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={String(row.name)} className="border-t border-border">
                <td className="px-3 py-2">{shown(row.name)}</td>
                <td className="px-3 py-2 tabular-nums">{numberText(Number(row.presentations ?? 0))}</td>
                <td className="px-3 py-2 tabular-nums">{numberText(Number(row.otc ?? 0))}</td>
                <td className="px-3 py-2 tabular-nums">{numberText(Number(row.prescription ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        {current > 1 ? (
          <Button variant="outline" asChild>
            <Link href={`/catalogo?seccion=marcas&q=${encodeURIComponent(query)}&pagina=${current - 1}`}>
              Anterior
            </Link>
          </Button>
        ) : null}
        {current < pages ? (
          <Button variant="outline" asChild>
            <Link href={`/catalogo?seccion=marcas&q=${encodeURIComponent(query)}&pagina=${current + 1}`}>
              Siguiente
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function sourceState(code: unknown, references: unknown): string {
  if (code === 'cima' && Number(references) > 0) return 'Incorporada';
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
            Código {shown(item.cn)}. {shown(item.note)} Inicio {shown(item.startedOn)}. Fin previsto{' '}
            {shown(item.expectedEndOn)}.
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

async function SyncSection({ profileId }: { profileId: string }) {
  const [status, storage] = await Promise.all([
    loadSyncStatus(profileId),
    loadStorage(profileId),
  ]);
  const schedules = asArray(status.schedules);
  const state = asArray(status.state);
  const runs = asArray(status.recentRuns);
  const openRuns = asArray(status.openRuns);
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
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-medium">Sincronización manual</h2>
            <p className="text-sm text-muted-foreground">
              Las programaciones automáticas siguen desactivadas.
            </p>
          </div>
          <SyncButton disabled={openRuns.length > 0} />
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
        <h2 className="font-medium">Historial de ejecuciones</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                {['Proceso', 'Estado', 'Inicio', 'Fin', 'Duración', 'Procesados', 'Altas', 'Actualizaciones', 'Errores', 'Checkpoint'].map((heading) => (
                  <th key={heading} className="px-3 py-2 font-medium">{heading}</th>
                ))}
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
                    <td className="px-3 py-2">{when(run.startedAt)}</td>
                    <td className="px-3 py-2">{when(run.finishedAt)}</td>
                    <td className="px-3 py-2">{lapse(run.startedAt, run.finishedAt)}</td>
                    <td className="px-3 py-2 tabular-nums">{numberText(Number(stats.events ?? stats.seen ?? stats.fetched ?? 0))}</td>
                    <td className="px-3 py-2 tabular-nums">{numberText(Number(stats.medicineInserted ?? stats.refInserted ?? 0))}</td>
                    <td className="px-3 py-2 tabular-nums">{numberText(Number(stats.medicineUpdated ?? stats.refUpdated ?? 0))}</td>
                    <td className="px-3 py-2">{run.lastError ? shown(run.lastError) : errors > 0 ? numberText(errors) : 'Sin errores'}</td>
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
