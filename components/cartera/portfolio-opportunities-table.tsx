'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import {
  createAccountFromOpportunityAction,
  linkOpportunityToAccountAction,
} from '@/app/(app)/cartera/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { PortfolioOpportunity } from '@/lib/cartera/types';

export function PortfolioOpportunitiesTable({
  opportunities,
  accounts,
}: {
  opportunities: PortfolioOpportunity[];
  accounts: { id: string; displayName: string }[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [choice, setChoice] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return opportunities;
    return opportunities.filter((item) =>
      [
        item.personName,
        item.email,
        item.phone,
        item.pharmacyText,
        item.message,
        item.interest,
        item.status,
        item.origin,
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }, [opportunities, query]);

  return (
    <div className="space-y-3">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar oportunidad pendiente"
        className="max-w-sm"
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="overflow-auto rounded-lg border">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="sticky top-0 bg-muted text-left">
            <tr>
              <th className="px-3 py-2">Persona</th>
              <th className="px-3 py-2">Farmacia indicada</th>
              <th className="px-3 py-2">Contacto</th>
              <th className="px-3 py-2">Interés</th>
              <th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Vincular</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td className="px-3 py-8 text-muted-foreground" colSpan={6}>
                  No hay oportunidades pendientes de vincular.
                </td>
              </tr>
            ) : (
              filtered.map((item) => (
                <tr key={item.id} className="border-t align-top">
                  <td className="px-3 py-3">
                    <div className="font-medium">{item.personName}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(item.receivedAt).toLocaleDateString('es-ES')}
                    </div>
                  </td>
                  <td className="px-3 py-3">{item.pharmacyText ?? 'Sin farmacia indicada'}</td>
                  <td className="px-3 py-3">
                    <div>{item.email ?? 'Sin email'}</div>
                    <div className="text-muted-foreground">{item.phone ?? ''}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div>{item.interest ?? '—'}</div>
                    <p className="mt-1 text-muted-foreground">{item.message}</p>
                  </td>
                  <td className="px-3 py-3">{item.status}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-col gap-2">
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2"
                        value={choice[item.id] ?? ''}
                        onChange={(event) =>
                          setChoice((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }))
                        }
                      >
                        <option value="">Elegir farmacia de cartera</option>
                        {accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.displayName}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        disabled={pending || !choice[item.id]}
                        onClick={async () => {
                          setPending(true);
                          setError(null);
                          const result = await linkOpportunityToAccountAction({
                            opportunityId: item.id,
                            accountId: choice[item.id],
                          });
                          setPending(false);
                          if (!result.ok) {
                            setError(result.error);
                            return;
                          }
                          router.refresh();
                        }}
                      >
                        Vincular a ficha
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={async () => {
                          setPending(true);
                          setError(null);
                          const result = await createAccountFromOpportunityAction({
                            opportunityId: item.id,
                          });
                          setPending(false);
                          if (!result.ok) {
                            setError(result.error);
                            return;
                          }
                          router.push(`/cartera/${result.accountId}`);
                        }}
                      >
                        Crear ficha de cartera
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
