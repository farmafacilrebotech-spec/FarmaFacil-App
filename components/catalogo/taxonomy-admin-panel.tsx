'use client';

import * as React from 'react';
import { toast } from 'sonner';

import {
  decideTaxonomyAction,
  editTaxonomyAction,
  proposeTaxonomyAction,
  revertTaxonomyAction,
} from '@/app/(app)/catalogo/taxonomia-acciones';
import type { FfTaxonomyCategory } from '@/lib/catalog/taxonomy';
import type { TaxonomySnapshot } from '@/lib/catalog/taxonomy-admin';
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

export function TaxonomyAdminPanel({
  commercial,
  internal,
  legacyAliases,
  snapshot,
}: {
  commercial: readonly FfTaxonomyCategory[];
  internal: readonly FfTaxonomyCategory[];
  legacyAliases: Array<{ legacy: string; slug: string }>;
  snapshot?: TaxonomySnapshot;
}) {
  const [query, setQuery] = React.useState('');
  const [draftName, setDraftName] = React.useState('');
  const [parentSlug, setParentSlug] = React.useState('dermocosmetica');
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState<{ id: string; name: string; parentSlug: string; evidence: string } | null>(null);
  const current = currentTaxonomyTree();
  const proposed = searchTaxonomyTree(query, proposedTaxonomyTree());
  const duplicates = detectTaxonomyDuplicates([
    ...new Set([
      ...commercial.map((item) => item.name),
      ...requestedCategoryMapping().map((item) => item.requested),
    ]),
  ]);
  const persisted = snapshot ?? { categories: [], subcategories: [], productTypes: [], proposals: [], audit: [] };

  async function propose(fictitious: boolean) {
    const name = draftName.trim();
    if (!name) {
      toast.error('Indica el nombre de la categoría o subcategoría.');
      return;
    }
    setBusy(true);
    const result = await proposeTaxonomyAction({
      kind: 'subcategory',
      parentSlug,
      name,
      evidence: fictitious ? 'Prueba ficticia de persistencia' : 'Propuesta de SuperAdmin',
      fictitious,
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setDraftName('');
    toast.message('Propuesta registrada. Pendiente de validación.');
  }

  async function decide(id: string, decision: 'accepted' | 'rejected', materialize: boolean) {
    setBusy(true);
    const result = await decideTaxonomyAction({
      id,
      decision,
      reason: materialize ? 'Aceptación de prueba ficticia' : 'Decisión de SuperAdmin',
      materialize,
    });
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    else toast.message(decision === 'accepted' ? 'Propuesta aceptada.' : 'Propuesta rechazada.');
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    const result = await editTaxonomyAction(editing);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setEditing(null);
    toast.message('Propuesta modificada. Sigue pendiente.');
  }

  async function revert(id: string) {
    setBusy(true);
    const result = await revertTaxonomyAction(id);
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    else toast.message('Propuesta revertida.');
  }

  return (
    <div className="space-y-8">
      <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
        Los 100 tipos FF-GEN son productos genéricos de solicitud. La taxonomía del Maestro clasifica referencias comerciales.
        Las subcategorías propuestas de la fase 5.3 siguen pendientes de tu revisión. No se han creado de forma definitiva.
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Buscar en el árbol</h2>
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar categoría, subcategoría o tipo" />
      </section>

      <section id="arbol" className="space-y-3">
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
                  <TableCell>{persisted.categories.find((item) => item.slug === category.slug)?.productCount ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section id="propuestas" className="space-y-3">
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
        <div className="grid gap-3 sm:grid-cols-[180px_1fr_auto_auto]">
          <div className="space-y-1.5">
            <Label>Categoría padre</Label>
            <Input value={parentSlug} onChange={(event) => setParentSlug(event.target.value)} placeholder="dermocosmetica" />
          </div>
          <div className="space-y-1.5">
            <Label>Nombre</Label>
            <Input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Nueva subcategoría o cambio" />
          </div>
          <div className="flex items-end"><Button type="button" disabled={busy} onClick={() => propose(false)}>Proponer alta</Button></div>
          <div className="flex items-end"><Button type="button" variant="outline" disabled={busy} onClick={() => propose(true)}>Proponer prueba ficticia</Button></div>
        </div>
        {editing ? (
          <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="editar-nombre">Nombre</Label>
              <Input id="editar-nombre" value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="editar-padre">Categoría padre</Label>
              <Input id="editar-padre" value={editing.parentSlug} onChange={(event) => setEditing({ ...editing, parentSlug: event.target.value })} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="editar-motivo">Motivo</Label>
              <Input id="editar-motivo" value={editing.evidence} onChange={(event) => setEditing({ ...editing, evidence: event.target.value })} />
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="button" disabled={busy} onClick={saveEdit}>Guardar cambios</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Cancelar</Button>
            </div>
          </div>
        ) : null}
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Propuesta</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Padre</TableHead>
                <TableHead>Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {persisted.proposals.length ? persisted.proposals.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.name}{item.fictitious ? ' · ficticia' : ''}</TableCell>
                  <TableCell>{item.status}</TableCell>
                  <TableCell>{item.parentSlug ?? '—'}</TableCell>
                  <TableCell className="space-x-2">
                    {item.status === 'pending' ? (
                      <>
                        <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing({ id: item.id, name: item.name, parentSlug: item.parentSlug ?? '', evidence: item.evidence ?? '' })}>Editar</Button>
                        <Button type="button" disabled={busy} onClick={() => decide(item.id, 'accepted', item.fictitious && item.name.startsWith('FF-TEST'))}>Aceptar</Button>
                        <Button type="button" variant="outline" disabled={busy} onClick={() => decide(item.id, 'rejected', false)}>Rechazar</Button>
                      </>
                    ) : null}
                    {item.status === 'accepted' || item.status === 'rejected' ? (
                      <Button type="button" variant="outline" disabled={busy} onClick={() => revert(item.id)}>Revertir</Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              )) : (
                <TableRow>
                  <TableCell colSpan={4}>No hay propuestas persistidas todavía.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section id="historial" className="space-y-3">
        <h2 className="text-base font-semibold">Historial de modificaciones</h2>
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Acción</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Autor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {persisted.audit.length ? persisted.audit.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{new Date(item.createdAt).toLocaleString('es-ES')}</TableCell>
                  <TableCell>{item.action}</TableCell>
                  <TableCell>{item.kind}</TableCell>
                  <TableCell>{item.actorName ?? '—'}</TableCell>
                </TableRow>
              )) : (
                <TableRow>
                  <TableCell colSpan={4}>Todavía no hay modificaciones persistidas.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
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
