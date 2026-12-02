/** Feedback inmediato en área cliente / QR. */
export default function PublicEntrypointLoading() {
  return (
    <div
      className="mx-auto flex min-h-[50vh] w-full max-w-lg flex-col gap-3 px-4 py-8"
      aria-busy="true"
    >
      <div className="h-7 w-40 animate-pulse rounded-lg bg-slate-200/80" />
      <div className="h-4 w-64 max-w-full animate-pulse rounded bg-slate-100" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl bg-slate-100" />
        ))}
      </div>
      <span className="sr-only">Cargando farmacia…</span>
    </div>
  );
}
