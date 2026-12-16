/**
 * Metadatos de build para QA (perfil / aviso PWA).
 * Solo datos públicos de entorno; sin secretos.
 */

export type AppBuildInfo = {
  appEnv: string;
  /** Commit corto o 'local'. */
  buildId: string;
  /** Etiqueta legible. */
  label: string;
};

export function getAppBuildInfo(
  env: NodeJS.ProcessEnv = process.env
): AppBuildInfo {
  const appEnv = (
    env.NEXT_PUBLIC_APP_ENV ||
    env.FF_APP_ENV ||
    env.VERCEL_ENV ||
    env.NODE_ENV ||
    'unknown'
  )
    .toString()
    .trim()
    .toLowerCase();

  const sha = (
    env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ||
    env.VERCEL_GIT_COMMIT_SHA ||
    ''
  )
    .toString()
    .trim();
  const deploymentId = (env.VERCEL_DEPLOYMENT_ID || '').toString().trim();
  const buildId = sha
    ? sha.slice(0, 7)
    : deploymentId
      ? deploymentId.slice(0, 8)
      : 'local';

  return {
    appEnv,
    buildId,
    label: `${appEnv} · ${buildId}`,
  };
}
