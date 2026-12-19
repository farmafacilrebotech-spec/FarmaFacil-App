import { publicFacingAppBaseUrl } from '../auth/public-facing-app-url.ts';

/**
 * Base URL para QR de ticket / seguimiento.
 * Staging → farmafacil-staging.vercel.app (nunca producción operativa).
 */
export function orderAccessPublicBaseUrl(): string {
  return publicFacingAppBaseUrl();
}

export function orderAccessPublicUrl(token: string): string {
  return `${orderAccessPublicBaseUrl()}/o/${encodeURIComponent(token)}`;
}
