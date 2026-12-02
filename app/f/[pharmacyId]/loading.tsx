/**
 * Shell inmediato al navegar entre pantallas de farmacia.
 * No sustituye la mejora real de latencia; da feedback &lt;300 ms.
 */
export default function PharmacyTenantLoading() {
  return (
    <div className="flex min-h-[50vh] flex-col gap-4 p-6" aria-busy="true">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-slate-200/80" />
      <div className="h-4 w-72 animate-pulse rounded bg-slate-100" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl bg-slate-100"
          />
        ))}
      </div>
      <span className="sr-only">Cargando panel de farmacia…</span>
    </div>
  );
}
