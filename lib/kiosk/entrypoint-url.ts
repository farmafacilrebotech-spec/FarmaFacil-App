/**
 * URL pública codificada en el QR de farmacia (public_entrypoints.public_id).
 * No autentica: la ruta /e/[publicId] es informativa / puerta de cliente.
 *
 * Usa `publicFacingAppBaseUrl` (no Auth `getAppBaseUrl`) para que staging
 * no genere QR hacia app.farmafacil.solutions.
 */

import { publicFacingAppBaseUrl } from '../auth/public-facing-app-url.ts';
import { pharmacyEntrypointPath } from './entrypoint-path.ts';

export { pharmacyEntrypointPath };

export function pharmacyEntrypointPublicUrl(publicId: string): string {
  const base = publicFacingAppBaseUrl();
  return `${base.replace(/\/$/, '')}${pharmacyEntrypointPath(publicId)}`;
}
