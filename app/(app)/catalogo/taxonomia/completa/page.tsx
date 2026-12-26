import Link from 'next/link';
import { redirect } from 'next/navigation';

import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { resolvePlatformAccess } from '@/lib/auth/platform';
import { progressiveClassificationPlan } from '@/lib/catalog/master-classification-plan';
import { currentPublicRestrictionsRemain, futureChannelMatrix } from '@/lib/catalog/medicine-channel-policy';
import { COMPLETE_TAXONOMY, TAXONOMY_NEEDS, completeTaxonomyCoverage, completeTaxonomyRows } from '@/lib/catalog/taxonomy-complete';
import { TAXONOMY_ATTRIBUTES } from '@/lib/catalog/taxonomy-proposal';

export default async function TaxonomiaCompletaPage() {
  const access = await resolvePlatformAccess();
  if (access.status === 'unauthenticated') redirect('/login');
  if (access.status !== 'authorized') redirect('/dashboard');

  const coverage = completeTaxonomyCoverage();
  const rows = completeTaxonomyRows();
  const plan = progressiveClassificationPlan();
  const restrictions = currentPublicRestrictionsRemain();

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-6">
      <PageHeader
        title="Propuesta completa de taxonomía"
        description="Fase 5.4 local. No crea subcategorías definitivas ni clasifica el Maestro."
      />
      <p className="text-sm">
        <Link className="underline" href="/catalogo/taxonomia">Volver a la gestión vigente</Link>
      </p>
      <p className="text-sm text-muted-foreground">
        {coverage.proposedCategories} categorías oficiales · {rows.length} combinaciones · {coverage.needs} necesidades · {coverage.attributes} atributos.
        El Excel de revisión está en docs/entregas/2026-12-24-fase54-taxonomia/taxonomia-completa-26-categorias.xlsx.
      </p>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Necesidades, no categorías</h2>
        <ul className="space-y-1 text-sm">
          {TAXONOMY_NEEDS.map((need) => (
            <li key={need.id}><span className="font-medium">{need.name}</span> · {need.definition}</li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Atributos independientes</h2>
        <p className="text-sm text-muted-foreground">{TAXONOMY_ATTRIBUTES.map((item) => item.name).join(' · ')}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Árbol propuesto</h2>
        {COMPLETE_TAXONOMY.map((category) => (
          <details key={category.slug} className="rounded-xl border px-4 py-3">
            <summary className="cursor-pointer font-medium">{category.name}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{category.notes}</p>
            <ul className="mt-2 space-y-1 text-sm">
              {category.subcategories.map((sub) => (
                <li key={sub.name}>
                  <span className="font-medium">{sub.name}</span>
                  {sub.status === 'propuesto' ? <Badge className="ml-2" variant="outline">Propuesta</Badge> : <Badge className="ml-2" variant="outline">Actual</Badge>}
                  <span className="text-muted-foreground"> · {sub.types.map((type) => type.name).join(', ')}</span>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Plan de clasificación del Maestro</h2>
        <p className="text-sm">No ejecutado. {plan.groups.map((group) => `${group.label}: ${group.count}`).join(' · ')}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Medicamentos y canales</h2>
        <p className="text-sm">
          Catálogo público {restrictions.catalog ? 'abierto' : 'cerrado'} · Carrito {restrictions.cart ? 'abierto' : 'cerrado'} ·
          Asistente {restrictions.assistant ? 'abierto' : 'cerrado'} · Pedidos {restrictions.orders ? 'abiertos' : 'cerrados'} ·
          Pagos {restrictions.payments ? 'abiertos' : 'cerrados'}.
        </p>
        <p className="text-sm text-muted-foreground">
          Matriz futura: kiosko, QR y aplicación móvil permanecen en {futureChannelMatrix().kiosk.visibility}.
        </p>
      </section>
    </div>
  );
}
