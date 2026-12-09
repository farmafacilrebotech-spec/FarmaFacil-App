'use client';

import Link from 'next/link';
import { Building2, ShoppingBag, UserRound } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Navegación inferior persistente del área cliente (móvil/PWA).
 */
export function CustomerAccountBottomNav({
  publicId,
  active = 'cuenta',
}: {
  publicId?: string | null;
  active?: 'catalogo' | 'farmacias' | 'cuenta';
}) {
  const items = [
    publicId
      ? {
          key: 'catalogo' as const,
          href: `/e/${publicId}/catalogo`,
          label: 'Catálogo',
          Icon: ShoppingBag,
        }
      : {
          key: 'catalogo' as const,
          href: '/cuenta/mis-farmacias',
          label: 'Catálogo',
          Icon: ShoppingBag,
        },
    {
      key: 'farmacias' as const,
      href: '/cuenta/mis-farmacias',
      label: 'Farmacias',
      Icon: Building2,
    },
    {
      key: 'cuenta' as const,
      href: publicId ? `/e/${publicId}/cuenta` : '/cuenta',
      label: 'Cuenta',
      Icon: UserRound,
    },
  ];

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#C5CCD3]/40 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#0B0B0B]/95"
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-lg items-stretch justify-around px-2 pt-1.5 sm:max-w-3xl">
        {items.map(({ key, href, label, Icon }) => {
          const isActive = active === key;
          return (
            <Link
              key={key}
              href={href}
              className={cn(
                'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition',
                isActive
                  ? 'text-[#1ABBB3]'
                  : 'text-slate-500 hover:text-[#0B0B0B] dark:text-slate-400 dark:hover:text-white'
              )}
            >
              <Icon
                className={cn(
                  'h-5 w-5',
                  isActive ? 'text-[#1ABBB3]' : 'text-current'
                )}
                aria-hidden
              />
              <span className="truncate">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
