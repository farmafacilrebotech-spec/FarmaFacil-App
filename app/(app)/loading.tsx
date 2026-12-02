/** Feedback inmediato en navegación SuperAdmin / plataforma. */
export default function PlatformAppLoading() {
  return (
    <div className="flex min-h-[40vh] flex-col gap-4 p-6" aria-busy="true">
      <div className="h-9 w-56 animate-pulse rounded-lg bg-slate-200/80" />
      <div className="h-4 w-80 max-w-full animate-pulse rounded bg-slate-100" />
      <div className="mt-2 space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
        ))}
      </div>
      <span className="sr-only">Cargando…</span>
    </div>
  );
}
