import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { PageHeader } from '@/components/shared/page-header';
import { resolvePlatformAccess } from '@/lib/auth/platform';
import { masterCatalogUiEnabled } from '@/lib/catalog/catalog-runtime';
import { loadDocumentaryBoard, loadRowHistory } from '@/lib/catalog/doc-import/store';
import { masterCatalogSchemaReady } from '@/lib/catalog/master-ready';
import { sheetFromReviewRow } from '@/lib/catalog/product-sheet';

export const dynamic = 'force-dynamic';

const RIGHTS: Record<string, string> = { unreviewed: 'Pendientes de revisión' };

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-1 rounded-xl border px-4 py-3 text-sm"><h2 className="font-semibold">{title}</h2>{children}</section>;
}

export default async function FichaProductoPage({ params }: { params: { importId: string; rowId: string } }) {
  const access = await resolvePlatformAccess();
  if (access.status === 'unauthenticated') redirect('/login');
  if (access.status !== 'authorized' || access.platformScope !== 'superadmin' || !masterCatalogUiEnabled() || !(await masterCatalogSchemaReady())) {
    redirect('/catalogo');
  }
  const data = await loadDocumentaryBoard(access.profile.id, params.importId);
  const row = data.rows.find((item) => (item as { id?: string }).id === params.rowId);
  if (!row) notFound();
  const images = (data.images as Array<{ row_id: string | null; file_name: string; withdrawn: boolean }>)
    .filter((image) => image.row_id === params.rowId && !image.withdrawn)
    .map((image) => image.file_name);
  const sheet = sheetFromReviewRow(row.payload as Record<string, unknown>, {
    images,
    locator: (row as { page_label?: string | null }).page_label ?? null,
    textRights: data.board.rights,
    imageRights: data.board.imageRights,
    history: await loadRowHistory(access.profile.id, params.rowId),
  });
  const missing = 'No documentado';
  const id = sheet.identification;

  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-4">
      <PageHeader title={id.name ?? 'Producto sin nombre'} description="Ficha interna. No está publicada." />
      <p className="text-sm"><Link className="underline" href={`/catalogo/revision/${params.importId}`}>Volver a la revisión</Link></p>
      {sheet.warnings.length ? <Block title="Avisos"><ul className="list-disc pl-5">{sheet.warnings.map((item) => <li key={item}>{item}</li>)}</ul></Block> : null}
      <Block title="Identificación">
        <p>Marca: {id.brand ?? missing}</p>
        <p>Laboratorio: {id.laboratory ?? missing}</p>
        <p>CN: {id.cn ?? missing} · EAN: {id.ean ?? missing}</p>
        <p>Presentación: {id.presentation ?? missing}</p>
        <p>
          Concentración: {id.parts.concentration ?? missing} · Dosis: {id.parts.dose ?? missing} · Contenido: {id.parts.content ?? missing}
          {' '}· Unidades: {id.parts.units ?? missing} · Envases: {id.parts.containers ?? missing}
        </p>
      </Block>
      <Block title="Clasificación">
        <p>{[sheet.classification.category, sheet.classification.subcategory, sheet.classification.productType].filter(Boolean).join(' / ') || 'Pendiente'}</p>
      </Block>
      <Block title="Características"><p>{sheet.characteristics ?? missing}</p></Block>
      <Block title="Para qué sirve"><p>{sheet.purpose ?? missing}</p></Block>
      <Block title="Modo de empleo"><p>{sheet.usage ?? missing}</p></Block>
      <Block title="Ingredientes destacados"><p>{sheet.ingredients ?? missing}</p></Block>
      <Block title="Necesidades relacionadas"><p>{sheet.needs.join(', ') || missing}</p></Block>
      <Block title="Sinónimos"><p>{sheet.synonyms.join(', ') || missing}</p></Block>
      <Block title="Términos de búsqueda"><p>{sheet.searchTerms.join(', ') || missing}</p></Block>
      <Block title="Imágenes"><p>{sheet.images.join(', ') || 'Sin imagen'}</p></Block>
      <Block title="Procedencia y derechos">
        <p>Origen: {sheet.provenance ?? missing}</p>
        <p>Textos: {RIGHTS[sheet.rights.texts ?? ''] ?? sheet.rights.texts ?? missing}</p>
        <p>Imágenes: {RIGHTS[sheet.rights.images ?? ''] ?? sheet.rights.images ?? missing}</p>
      </Block>
      <Block title="Historial">
        {sheet.history.length ? <ul className="space-y-1">{sheet.history.map((item) => <li key={item.at + item.action}>{new Date(item.at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })} · {item.action} · {item.author}</li>)}</ul> : <p>Sin cambios registrados</p>}
      </Block>
    </div>
  );
}
