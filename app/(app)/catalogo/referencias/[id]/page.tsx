import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ImageStatus } from '@/components/catalogo/master/image-status';
import { ReferenceEnrichmentForm } from '@/components/catalogo/master/reference-enrichment-form';
import { Card } from '@/components/ui/card';
import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';
import { masterCatalogUiEnabled } from '@/lib/catalog/catalog-runtime';
import { loadSheet } from '@/lib/catalog/master-admin';
import { formatSpanishDate } from '@/lib/catalog/master-format';
import { labels } from '@/lib/catalog/master-labels';

function shown(value: unknown): string {
  const clean = String(value ?? '').trim();
  return clean || 'No informado';
}

function when(value: unknown, mode: 'date' | 'datetime' = 'datetime'): string {
  return formatSpanishDate(value, mode);
}

function prescription(value: unknown): string {
  if (value === true) return 'Con receta';
  if (value === false) return 'Sin receta';
  return 'Pendiente de clasificación';
}

function rows(items: Array<[string, unknown]>) {
  return (
    <dl className="grid gap-2 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm text-foreground">{shown(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function ReferenceSheetPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams?: { volver?: string };
}) {
  if (!masterCatalogUiEnabled()) notFound();
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') notFound();
  const sheet = await loadSheet(access.staff.profile_id, params.id);
  if (!sheet) notFound();
  const volver = searchParams?.volver;
  const back =
    volver && !volver.includes('://') && !volver.startsWith('//')
      ? `/catalogo?${volver}`
      : '/catalogo?seccion=referencias';
  const images = Array.isArray(sheet.images)
    ? sheet.images.filter((image, index, list) => {
        const url = image && typeof image === 'object' ? (image as { officialUrl?: string }).officialUrl : '';
        return list.findIndex((item) => (item as { officialUrl?: string }).officialUrl === url) === index;
      })
    : [];
  const supply = Array.isArray(sheet.supply) ? sheet.supply : [];
  const alerts = Array.isArray(sheet.alerts) ? sheet.alerts : [];
  const conflicts = Array.isArray(sheet.conflicts) ? sheet.conflicts : [];
  const history = Array.isArray(sheet.history) ? sheet.history : [];
  const hasPhoto = images.length > 0;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4">
      <Link href={back} className="text-sm text-primary underline underline-offset-2">
        Volver al listado
      </Link>
      <div>
        <h1 className="text-2xl font-semibold">{shown(sheet.name)}</h1>
        <p className="text-sm text-muted-foreground">
          Esta presentación no se publica ni se ofrece a clientes. El bloqueo comercial sigue activo.
        </p>
      </div>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Información comercial</h2>
        {rows([
          ['Nombre', sheet.name],
          ['Código nacional', sheet.cn],
          ['EAN / GTIN', sheet.barcode],
          ['Número de registro', sheet.registration],
          ['Marca', sheet.brand],
          ['Laboratorio', sheet.laboratory],
          ['Formato', sheet.format],
          ['Familia', sheet.family],
          ['Subfamilia', sheet.subfamily],
          ['Descripción', sheet.description],
          ['Sinónimos', Array.isArray(sheet.synonyms) ? sheet.synonyms.join(', ') : sheet.synonyms],
          ['Etiquetas de búsqueda', Array.isArray(sheet.searchTags) ? sheet.searchTags.join(', ') : sheet.searchTags],
          ['Proveedor de origen', sheet.originSupplier ?? sheet.source],
          ['Derechos de textos', sheet.textReuseRights],
          ['Derechos de imágenes', sheet.imageReuseRights],
          ['Fecha de actualización', when(sheet.updatedAt)],
          ['Clasificación', labels.productType(String(sheet.productType ?? ''))],
        ])}
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Enriquecimiento y derechos</h2>
        <p className="text-sm text-muted-foreground">
          Descripción, sinónimos, etiquetas, fotografía y procedencia. Guardar no
          duplica la referencia. Precio y stock no se editan aquí.
        </p>
        <ReferenceEnrichmentForm
          refId={params.id}
          description={String(sheet.description ?? '')}
          synonyms={Array.isArray(sheet.synonyms) ? sheet.synonyms.join(', ') : ''}
          searchTags={Array.isArray(sheet.searchTags) ? sheet.searchTags.join(', ') : ''}
          originSupplier={String(sheet.originSupplier ?? '')}
        />
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Información regulatoria</h2>
        {rows([
          ['Condición de prescripción', prescription(sheet.prescription)],
          ['Autorización', labels.authorization(String(sheet.authorization ?? ''))],
          ['Comercialización', labels.commercialization(String(sheet.commercialization ?? ''))],
          ['Fecha de autorización', when(sheet.authorizationAt, 'date')],
          ['Fecha de suspensión', when(sheet.suspensionAt, 'date')],
          ['Fecha de revocación', when(sheet.revocationAt, 'date')],
          ['Publicación', labels.publication(String(sheet.publication ?? ''))],
          ['Validación', labels.validation(String(sheet.validation ?? ''))],
        ])}
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Información farmacéutica</h2>
        {rows([
          ['Principios activos', sheet.ingredients],
          ['Dosis', sheet.dose],
          ['Forma farmacéutica', sheet.form],
          ['Vías de administración', sheet.routes],
          ['ATC', [sheet.atcCode, sheet.atcName].filter(Boolean).join(' · ')],
        ])}
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Documentación oficial</h2>
        <OfficialLink label="Prospecto" href={sheet.leafletUrl} updated={sheet.leafletUpdatedAt} />
        <OfficialLink
          label="Ficha técnica"
          href={sheet.technicalSheetUrl}
          updated={sheet.technicalSheetUpdatedAt}
        />
      </Card>
      <Card className="space-y-3 p-4">
        <h2 className="font-medium">Imágenes</h2>
        <p className="text-sm text-muted-foreground">
          La autorización sanitaria del medicamento es independiente de los derechos de
          reutilización de la fotografía. La imagen no se muestra mientras esos derechos no
          estén verificados.
        </p>
        {!hasPhoto ? (
          <ImageStatus hasPhoto={false} photoAuthorized={false} />
        ) : (
          images.map((image, index) => {
            const item = image as { kind?: string; license?: string; officialUrl?: string; updatedAt?: string };
            return (
              <div key={`${item.kind ?? 'imagen'}-${index}`} className="space-y-1">
                <p className="text-sm">{labels.photoKind(item.kind)}</p>
                <ImageStatus
                  hasPhoto
                  photoAuthorized={item.license === 'commercial_cleared'}
                  officialUrl={item.officialUrl}
                />
                <p className="text-xs text-muted-foreground">Actualización {when(item.updatedAt)}</p>
              </div>
            );
          })
        )}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Alertas</h2>
        {supply.length === 0 && alerts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Sin alertas en esta ficha.</p>
        ) : null}
        {supply.map((item, index) => {
          const row = item as { active?: boolean; note?: string; startedOn?: string; expectedEndOn?: string };
          return (
            <p key={`supply-${index}`} className="text-sm">
              {row.active ? 'Problema de suministro activo. ' : 'Problema de suministro histórico. '}
              {shown(row.note)} Inicio {when(row.startedOn, 'date')}. Fin previsto {when(row.expectedEndOn, 'date')}.
            </p>
          );
        })}
        {alerts.map((item, index) => {
          const row = item as { kind?: string; summary?: string; createdAt?: string };
          return (
            <p key={`alert-${index}`} className="text-sm">
              {when(row.createdAt)}. {labels.alert(row.kind)}. {shown(row.summary)}
            </p>
          );
        })}
      </Card>
      <Card className="space-y-2 p-4">
        <h2 className="font-medium">Trazabilidad</h2>
        {rows([
          ['Fuente', sheet.source],
          ['Última actualización', when(sheet.updatedAt)],
          ['Datos validados', labels.validation(String(sheet.validation ?? ''))],
        ])}
        <h3 className="pt-2 text-sm font-medium">Conflictos</h3>
        {conflicts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay conflictos abiertos en esta ficha.</p>
        ) : (
          conflicts.map((item, index) => {
            const row = item as { field?: string; status?: string; createdAt?: string };
            return (
              <p key={`conflict-${index}`} className="text-sm">
                {shown(row.field)}. {row.status === 'open' ? 'Abierto' : 'Cerrado'}. {when(row.createdAt)}.
              </p>
            );
          })
        )}
        <h3 className="pt-2 text-sm font-medium">Historial de modificaciones</h3>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay cambios registrados en esta ficha.</p>
        ) : (
          history.map((item, index) => {
            const row = item as { field?: string; oldValue?: string; newValue?: string; changedAt?: string };
            return (
              <p key={`history-${index}`} className="text-sm">
                {when(row.changedAt)}. {shown(row.field)}: {shown(row.oldValue)} → {shown(row.newValue)}
              </p>
            );
          })
        )}
        <p className="text-sm text-muted-foreground">
          El contenido original completo no se muestra en esta ficha.
        </p>
      </Card>
    </div>
  );
}

function OfficialLink({
  label,
  href,
  updated,
}: {
  label: string;
  href: unknown;
  updated: unknown;
}) {
  const url = typeof href === 'string' && href.startsWith('https://') ? href : null;
  return (
    <p className="text-sm">
      {label}:{' '}
      {url ? (
        <a href={url} target="_blank" rel="noreferrer noopener" className="text-primary underline">
          Abrir documento oficial
        </a>
      ) : (
        'No informado'
      )}
      . Actualización {when(updated)}.
    </p>
  );
}
