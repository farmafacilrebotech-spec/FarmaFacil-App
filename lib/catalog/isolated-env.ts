const SHARED_MARKERS = [
  'dazfdcjscnpfvhcyjddt',
  'gsnohwsvjxpjfcsstnfd',
  'farmafacil-staging',
  'app.farmafacil',
];

/** Auth y datos locales solo si la URL apunta a la base aislada de esta fase. */
export function isolatedCatalogConfigured(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if ((env.FF_ISOLATED_CATALOG ?? '').trim() !== '1') return false;
  const raw = (env.FF_ISOLATED_DATABASE_URL ?? '').trim();
  if (!raw) return false;
  if (SHARED_MARKERS.some((marker) => raw.toLowerCase().includes(marker))) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  const protocol = parsed.protocol;
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') return false;
  if (parsed.hostname !== '127.0.0.1') return false;
  if (parsed.port !== '54540') return false;
  if (parsed.pathname !== '/farmafacil_cima_a1') return false;
  return (env.FF_ISOLATED_SESSION_SECRET ?? '').trim().length >= 32;
}
