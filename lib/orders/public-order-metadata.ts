import type { Metadata } from 'next';

import { publicFacingAppBaseUrl } from '../auth/public-facing-app-url.ts';

/**
 * Metadatos de /o/[token] (seguimiento público de pedido).
 *
 * Estáticos a propósito: al compartir el enlace (WhatsApp, etc.) NO deben aparecer
 * PII, productos ni importes, ni heredar el Open Graph del panel staff del layout
 * raíz. Siempre noindex. El token nunca se refleja en los metadatos.
 */
export const PUBLIC_ORDER_OG_TITLE = 'FarmaFácil · Seguimiento de pedido';
export const PUBLIC_ORDER_OG_DESCRIPTION =
  'Consulta el estado de tu pedido y cuándo está listo para recoger en tu farmacia';
export const PUBLIC_ORDER_OG_IMAGE_PATH = '/images/logos/farmafacil-logo-512.png';

export function buildPublicOrderMetadata(
  env: NodeJS.ProcessEnv = process.env
): Metadata {
  const base = publicFacingAppBaseUrl(env).replace(/\/$/, '');
  // URL absoluta: WhatsApp/Facebook no resuelven rutas relativas de og:image.
  const imageUrl = `${base}${PUBLIC_ORDER_OG_IMAGE_PATH}`;

  return {
    title: PUBLIC_ORDER_OG_TITLE,
    description: PUBLIC_ORDER_OG_DESCRIPTION,
    robots: { index: false, follow: false, nocache: true },
    referrer: 'no-referrer',
    openGraph: {
      type: 'website',
      siteName: 'FarmaFácil',
      title: PUBLIC_ORDER_OG_TITLE,
      description: PUBLIC_ORDER_OG_DESCRIPTION,
      images: [
        {
          url: imageUrl,
          width: 512,
          height: 512,
          alt: 'FarmaFácil',
        },
      ],
    },
    twitter: {
      card: 'summary',
      title: PUBLIC_ORDER_OG_TITLE,
      description: PUBLIC_ORDER_OG_DESCRIPTION,
      images: [imageUrl],
    },
  };
}
