'use client';

import * as React from 'react';
import { toast } from 'sonner';

import { decideRuleAction, proposeRuleAction } from '@/app/(app)/catalogo/reglas-acciones';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { ClassificationValue, RuleScope, RuleStatus } from '@/lib/catalog/correction-rules';
import type { CorrectionSnapshot } from '@/lib/catalog/correction-store';

const SCOPES: Record<RuleScope, string> = {
  product: 'Solo este producto', range: 'Gama', brand: 'Marca', laboratory: 'Laboratorio', general: 'General',
};
const STATUS: Record<RuleStatus, string> = {
  pending: 'Pendiente', approved: 'Aprobada', rejected: 'Rechazada', inactive: 'Desactivada', reverted: 'Revertida',
};
const NEXT: Record<RuleStatus, Array<[RuleStatus, string]>> = {
  pending: [['approved', 'Aprobar'], ['rejected', 'Rechazar']],
  approved: [['inactive', 'Desactivar'], ['reverted', 'Revertir']],
  inactive: [['approved', 'Volver a activar'], ['reverted', 'Revertir']],
  rejected: [],
  reverted: [],
};

function path(value: ClassificationValue) {
  return [value.category, value.subcategory, value.productType].filter(Boolean).join(' / ') || 'Sin clasificar';
}

function when(value: string) {
  return new Date(value).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' });
}

export function CorrectionRulesPanel({ snapshot }: { snapshot: CorrectionSnapshot }) {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [scope, setScope] = React.useState<RuleScope>('product');
  const [range, setRange] = React.useState('');
  const [condition, setCondition] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error ?? 'No se pudo guardar el cambio.');
      return;
    }
    toast.success(done);
    setOpenId(null);
  }

  function open(id: string) {
    setOpenId(openId === id ? null : id);
    setScope('product');
    setRange('');
    setCondition('');
    setReason('');
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Reglas</h2>
        {snapshot.rules.length ? snapshot.rules.map((rule) => (
          <div key={rule.id} className="space-y-2 rounded-xl border px-4 py-3 text-sm">
            <p>
              <Badge variant="outline" className="mr-2">{STATUS[rule.status]}</Badge>
              {SCOPES[rule.scope]}{rule.scopeValue && rule.scope !== 'product' ? `: ${rule.scopeValue}` : ''}
              {rule.condition ? ` · el nombre contiene «${rule.condition}»` : ''}
            </p>
            <p>Clasificar en {path(rule.value)}</p>
            {rule.reason ? <p className="text-muted-foreground">Motivo: {rule.reason}</p> : null}
            <div className="flex flex-wrap gap-2">
              {NEXT[rule.status].map(([status, label]) => (
                <Button key={status} size="sm" variant="outline" disabled={busy}
                  onClick={() => run(() => decideRuleAction({ id: rule.id, status, reason: '' }), `Regla: ${STATUS[status].toLowerCase()}.`)}>
                  {label}
                </Button>
              ))}
            </div>
          </div>
        )) : <p className="text-sm text-muted-foreground">No hay reglas.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Correcciones registradas</h2>
        {snapshot.corrections.length ? snapshot.corrections.map((item) => (
          <div key={item.id} className="space-y-2 rounded-xl border px-4 py-3 text-sm">
            <p className="font-medium">{[item.productName, item.brand, item.laboratory].filter(Boolean).join(' · ')}</p>
            <p>{path(item.previous)} → {path(item.next)}</p>
            <p className="text-muted-foreground">{item.author} · {when(item.createdAt)}</p>
            {item.evidence ? <p className="text-muted-foreground">Evidencia: {item.evidence}</p> : null}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => open(item.id)}>Proponer regla</Button>
            {openId === item.id ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Alcance
                  <select className="mt-1 w-full rounded-md border px-2 py-2" value={scope} onChange={(event) => setScope(event.target.value as RuleScope)}>
                    {Object.entries(SCOPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                {scope === 'range' ? <label>Nombre de la gama<Input value={range} onChange={(event) => setRange(event.target.value)} /></label> : null}
                {scope !== 'product' ? <label>Palabras que debe contener el nombre<Input value={condition} onChange={(event) => setCondition(event.target.value)} /></label> : null}
                <label>Motivo<Input value={reason} onChange={(event) => setReason(event.target.value)} /></label>
                <div className="sm:col-span-2">
                  <Button size="sm" disabled={busy} onClick={() => run(
                    () => proposeRuleAction({ correctionId: item.id, scope, range, condition, reason }),
                    'Regla propuesta. No se aplica hasta que la apruebes.'
                  )}>Guardar propuesta</Button>
                </div>
              </div>
            ) : null}
          </div>
        )) : <p className="text-sm text-muted-foreground">No hay correcciones. Se registran al cambiar la clasificación de un producto en la revisión.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Historial de reglas</h2>
        <ul className="space-y-1 text-sm">
          {snapshot.history.map((item) => (
            <li key={item.id}>{when(item.createdAt)} · {item.author} · {item.previous ? `${STATUS[item.previous as RuleStatus]} → ` : ''}{STATUS[item.next as RuleStatus]}{item.reason ? ` · ${item.reason}` : ''}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
