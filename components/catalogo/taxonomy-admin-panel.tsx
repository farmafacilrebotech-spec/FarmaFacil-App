'use client';

import * as React from 'react';
import { toast } from 'sonner';

import type { FfTaxonomyCategory } from '@/lib/catalog/taxonomy';
import {
  TAXONOMY_ATTRIBUTES,
  TAXONOMY_OVERLAPS,
  currentTaxonomyTree,
  detectTaxonomyDuplicates,
  proposedTaxonomyTree,
  requestedCategoryMapping,
  searchTaxonomyTree,
} from '@/lib/catalog/taxonomy-proposal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type DraftChange = {
  id: string;
  action: 'crear' | 'modificar' | 'desactivar' | 'reasignar';
  target: string;
  detail: string;
  at: string;
};

export function TaxonomyAdminPanel({
  commercial,
  internal,
  legacyAliases,
}: {
  commercial: readonly FfTaxonomyCategory[];
  internal: readonly FfTaxonomyCategory[];
  legacyAliases: Array<{ legacy: string; slug: string }>;
}) {
  const [query, setQuery] = React.useState('');
  const [draftName, setDraftName] = React.useState('');
  const [drafts, setDrafts] = React.useState<DraftChange[]>([]);
  const current = currentTaxonomyTree();
  const proposed = searchTaxonomyTree(query, proposedTaxonomyTree());
  const duplicates = detectTaxonomyDuplicates([
    ...new Set([
      ...commercial.map((item) => item.name),
      ...requestedCategoryMapping().map((item) => item.requested),
    ]),
  ]);

  function addDraft(action: DraftChange['action']) {
    const name = draftName.trim();
    if (!name) {
      toast.error('Indica el nombre de la categoría o subcategoría.');
      return;
    }
    setDrafts((prev) => [
      {
        id: `${Date.now()}`,
        action,
        target: name,
        detail: 'Borrador local. No se incorpora a la taxonomía definitiva.',
        at: new Date().toLocaleString('es-ES'),
      },
      ...prev,
    ]);
    setDraftName('');
    toast.message('Cambio registrado como propuesta. Pendiente de validación.');
  }

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
        Los 100 tipos FF-GEN son productos genéricos de solicitud. La taxonomía del Maestro clasifica referencias comerciales.
        Esta fase no crea categorías definitivas ni aplica migraciones. Las propuestas quedan pendientes de validación.
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Buscar en el árbol</h2>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar categoría, subcategoría o tipo" />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Taxonomía vigente ({commercial.length} categorías comerciales)</h2>
        <p className="text-sm text-muted-foreground">
          En STAGING hay 46.771 referencias comerciales y ninguna tiene todavía categoría asignada en el Maestro.
          Los recuentos de productos por categoría se mostrarán cuando existan esas asociaciones.
        </p>
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Categoría</TableHead>
                <TableHead>Subcategorías actuales</TableHead>
                <TableHead>Tipos FF-GEN / Maestro</TableHead>
                <TableHead>Referencias comerciales</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {current.map((category) => (
                <TableRow key={category.slug}>
                  <TableCell className="font-medium">{category.name}</TableCell>
                  <TableCell>{category.subcategories.map((item) => item.name).join(', ') || 'Sin subcategorías persistidas en el Maestro de 100 tipos'}</TableCell>
                  <TableCell>{category.subcategories.reduce((sum, item) => sum + item.types.length, 0)}</TableCell>
                  <TableCell>0</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Propuesta pendiente de aceptación</h2>
        <p className="text-sm text-muted-foreground">Incluye las categorías actuales y las subcategorías nuevas sugeridas. Ninguna se ha creado en base de datos.</p>
        <div className="space-y-3">
          {proposed.map((category) => (
            <details key={category.slug} className="rounded-xl border px-4 py-3">
              <summary className="cursor-pointer font-medium">{category.name}</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {category.subcategories.map((sub) => (
                  <li key={sub.name}>
                    <span className="font-medium">{sub.name}</span>
                    {sub.status === 'proposed' ? <Badge className="ml-2" variant="outline">Propuesta</Badge> : null}
                    <span className="text-muted-foreground"> · {sub.types.map((type) => type.name).join(', ') || 'Sin tipos'}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Correspondencia con los nombres pedidos</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre pedido</TableHead>
              <TableHead>Categoría existente</TableHead>
              <TableHead>Acción propuesta</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requestedCategoryMapping().map((row) => (
              <TableRow key={row.requested}>
                <TableCell>{row.requested}</TableCell>
                <TableCell>{row.existing ?? 'No existe'}</TableCell>
                <TableCell>{row.action}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Solapamientos y equivalencias</h2>
        <ul className="space-y-2 text-sm">
          {TAXONOMY_OVERLAPS.map((item) => (
            <li key={`${item.left}-${item.right}`} className="rounded-lg border px-3 py-2">
              <span className="font-medium">{item.left}</span> ↔ {item.right}. {item.recommendation}
            </li>
          ))}
        </ul>
        {duplicates.length ? (
          <p className="text-sm text-muted-foreground">Posibles duplicados detectados: {duplicates.map((item) => `${item.left} / ${item.right}`).join('; ')}</p>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Atributos independientes</h2>
        <p className="text-sm text-muted-foreground">No son obligatorios para todos los productos.</p>
        <div className="flex flex-wrap gap-2">
          {TAXONOMY_ATTRIBUTES.map((item) => (
            <Badge key={item.id} variant="secondary">{item.name}</Badge>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Crear, modificar o desactivar con trazabilidad</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
          <div className="space-y-1.5">
            <Label>Nombre</Label>
            <Input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Nueva subcategoría o cambio" />
          </div>
          <div className="flex items-end"><Button type="button" onClick={() => addDraft('crear')}>Proponer alta</Button></div>
          <div className="flex items-end"><Button type="button" variant="outline" onClick={() => addDraft('modificar')}>Proponer cambio</Button></div>
          <div className="flex items-end"><Button type="button" variant="outline" onClick={() => addDraft('desactivar')}>Proponer baja</Button></div>
        </div>
        <Button type="button" variant="outline" onClick={() => addDraft('reasignar')}>Proponer reasignación controlada</Button>
        {drafts.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Acción</TableHead>
                <TableHead>Destino</TableHead>
                <TableHead>Detalle</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {drafts.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.at}</TableCell>
                  <TableCell>{item.action}</TableCell>
                  <TableCell>{item.target}</TableCell>
                  <TableCell>{item.detail}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Estados internos y alias de conservación</h2>
        <ul className="space-y-2 text-sm">
          {internal.map((item) => (
            <li key={item.slug}>{item.name} · {item.slug}</li>
          ))}
          {legacyAliases.map((item) => (
            <li key={item.legacy}>{item.legacy} → {item.slug}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
