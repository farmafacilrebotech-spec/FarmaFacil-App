import Link from 'next/link';

export type SortDirection = 'asc' | 'desc';

/**
 * Cabecera ordenable por enlace. El primer uso deja el criterio en ascendente
 * salvo que la columna ya esté activa. Sirve con teclado y no depende de
 * JavaScript en el cliente.
 */
export function SortableHeader({
  label,
  column,
  activeColumn,
  direction,
  hrefFor,
  numeric = false,
}: {
  label: string;
  column: string;
  activeColumn: string;
  direction: SortDirection;
  hrefFor: (column: string, direction: SortDirection) => string;
  numeric?: boolean;
}) {
  const active = activeColumn === column;
  const next: SortDirection = active && direction === 'asc' ? 'desc' : 'asc';
  return (
    <th
      aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-3 py-2 font-medium ${numeric ? 'text-right' : 'text-left'}`}
    >
      <Link
        href={hrefFor(column, next)}
        className={`inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
          numeric ? 'w-full justify-end' : ''
        }`}
      >
        <span>{label}</span>
        <span aria-hidden="true" className="text-xs">
          {active ? (direction === 'asc' ? '↑' : '↓') : '↕'}
        </span>
        <span className="sr-only">
          {active
            ? direction === 'asc'
              ? 'Orden ascendente. Activar para orden descendente.'
              : 'Orden descendente. Activar para orden ascendente.'
            : 'Activar para ordenar de forma ascendente.'}
        </span>
      </Link>
    </th>
  );
}
