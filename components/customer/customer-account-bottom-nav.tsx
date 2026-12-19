'use client';

import Link from 'next/link';
import { Building2, MessageCircle, ShoppingBag, UserRound } from 'lucide-react';

import {
  dispatchOpenAssistant,
  useCustomerAssistantHost,
} from '@/components/customer/customer-assistant-host';
import { cn } from '@/lib/utils';

/**
 * Navegación inferior persistente del área cliente (móvil/PWA/escritorio).
 * Catálogo | Farmacias | Asistente | Cuenta
 */
export function CustomerAccountBottomNav({
  publicId,
  active = 'cuenta',
}: {
  publicId?: string | null;
  active?: 'catalogo' | 'farmacias' | 'asistente' | 'cuenta';
}) {
  const assistant = useCustomerAssistantHost();

  const catalogHref = publicId
    ? `/e/${publicId}/catalogo`
    : '/cuenta/mis-farmacias';
  const cuentaHref = publicId ? `/e/${publicId}/cuenta` : '/cuenta';

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#C5CCD3]/40 bg-white/95 backdrop-blur dark:border-white/10 dark:bg-[#0B0B0B]/95"
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-lg items-stretch justify-around px-1 pt-1.5 sm:max-w-3xl">
        <Link
          href={catalogHref}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium transition',
            active === 'catalogo'
              ? 'text-[#1ABBB3]'
              : 'text-slate-500 hover:text-[#0B0B0B] dark:text-slate-400 dark:hover:text-white'
          )}
        >
          <ShoppingBag className="h-5 w-5" aria-hidden />
          <span className="truncate">Catálogo</span>
        </Link>

        <Link
          href="/cuenta/mis-farmacias"
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium transition',
            active === 'farmacias'
              ? 'text-[#1ABBB3]'
              : 'text-slate-500 hover:text-[#0B0B0B] dark:text-slate-400 dark:hover:text-white'
          )}
        >
          <Building2 className="h-5 w-5" aria-hidden />
          <span className="truncate">Farmacias</span>
        </Link>

        {publicId ? (
          <button
            type="button"
            onClick={() => {
              assistant.openAssistant();
              dispatchOpenAssistant({ publicId });
            }}
            className={cn(
              'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-semibold transition',
              active === 'asistente' || assistant.isOpen
                ? 'text-[#1ABBB3]'
                : 'text-[#1ABBB3]/90 hover:text-[#0B6F6A]'
            )}
            aria-label="Abrir asistente FarmaFácil"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1ABBB3] text-white shadow-sm shadow-teal-900/15">
              <MessageCircle className="h-4 w-4" aria-hidden />
            </span>
            <span className="truncate">Asistente</span>
          </button>
        ) : (
          <Link
            href="/cuenta/mis-farmacias?next=asistente"
            className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-semibold text-[#1ABBB3]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1ABBB3] text-white">
              <MessageCircle className="h-4 w-4" aria-hidden />
            </span>
            <span className="truncate">Asistente</span>
          </Link>
        )}

        <Link
          href={cuentaHref}
          className={cn(
            'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-medium transition',
            active === 'cuenta'
              ? 'text-[#1ABBB3]'
              : 'text-slate-500 hover:text-[#0B0B0B] dark:text-slate-400 dark:hover:text-white'
          )}
        >
          <UserRound className="h-5 w-5" aria-hidden />
          <span className="truncate">Cuenta</span>
        </Link>
      </div>
    </nav>
  );
}
