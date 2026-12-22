'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ChevronRight } from 'lucide-react';

import { cn } from '@/lib/utils';

const labels: Record<string, string> = {
  dashboard: 'Dashboard',
  farmacias: 'Farmacias',
  clientes: 'Clientes',
  catalogo: 'Catálogo',
  pedidos: 'Pedidos',
  promociones: 'Promociones',
  contratos: 'Contratos',
  tarifas: 'Tarifas y simulador',
  configuracion: 'Configuración',
  ayuda: 'Centro de ayuda',
  usuarios: 'Usuarios',
  perfil: 'Mi perfil',
  nueva: 'Nueva',
  login: 'Acceso',
  qr: 'QR de mi farmacia',
  emails: 'Emails',
  compose: 'Nuevo email',
  inbox: 'Recibidos',
  sends: 'Enviados',
  drafts: 'Borradores',
  templates: 'Plantillas',
  trash: 'Papelera',
  cartera: 'Cartera',
  oportunidades: 'Oportunidades pendientes',
  presupuestos: 'Presupuestos',
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function composeLabel(search: URLSearchParams): string {
  if (search.get('editTemplate')) return 'Editar plantilla';
  if (search.get('newTemplate') === '1') return 'Nueva plantilla';
  if (search.get('draft')) return 'Editar borrador';
  return 'Nuevo email';
}

export function Breadcrumbs({ className }: { className?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0) return null;

  const items = segments.map((seg, i) => ({
    label:
      seg === 'compose'
        ? composeLabel(searchParams)
        : segments[i - 1] === 'cartera' && UUID_RE.test(seg)
          ? 'Ficha comercial'
          : labels[seg] ?? seg,
    href: '/' + segments.slice(0, i + 1).join('/'),
    last: i === segments.length - 1,
  }));

  return (
    <nav
      aria-label="Ruta de navegación"
      className={cn('flex min-w-0 items-center text-sm', className)}
    >
      <ol className="flex min-w-0 items-center gap-1.5 overflow-hidden">
        {items.map((item, i) => (
          <li
            key={item.href}
            className={cn(
              'flex min-w-0 items-center gap-1.5',
              item.last ? 'min-w-0' : 'shrink-0'
            )}
          >
            {i > 0 && (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />
            )}
            {item.last ? (
              <span
                className="block truncate font-medium text-foreground"
                aria-current="page"
                title={item.label}
              >
                {item.label}
              </span>
            ) : (
              <Link
                href={item.href}
                className="shrink-0 whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
