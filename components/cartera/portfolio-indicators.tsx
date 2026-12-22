import Link from 'next/link';

import type { PortfolioIndicators } from '@/lib/cartera/types';

const ITEMS: Array<{
  key: keyof PortfolioIndicators;
  label: string;
  href?: string;
}> = [
  { key: 'pharmacies', label: 'Farmacias' },
  { key: 'contacted', label: 'Contactadas' },
  { key: 'inDemo', label: 'En demostración' },
  { key: 'proposals', label: 'En propuesta' },
  { key: 'pilotInterest', label: 'Interés en piloto' },
  { key: 'pendingNextAction', label: 'Con próxima acción' },
  {
    key: 'unlinkedOpportunities',
    label: 'Oportunidades por vincular',
    href: '/cartera/oportunidades',
  },
];

export function PortfolioIndicatorsBar({
  indicators,
}: {
  indicators: PortfolioIndicators;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-7">
      {ITEMS.map((item) => {
        const value = indicators[item.key];
        const content = (
          <>
            <div className="text-xs text-muted-foreground">{item.label}</div>
            <div className="mt-1 text-2xl font-semibold">{value}</div>
          </>
        );
        return item.href ? (
          <Link
            key={item.key}
            href={item.href}
            className="rounded-lg border p-3 hover:bg-muted/40"
          >
            {content}
          </Link>
        ) : (
          <div key={item.key} className="rounded-lg border p-3">
            {content}
          </div>
        );
      })}
    </div>
  );
}
