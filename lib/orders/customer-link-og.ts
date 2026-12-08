import type { Metadata } from 'next';

import { publicFacingAppBaseUrl } from '../auth/public-facing-app-url.ts';

/**
 * Miniatura Open Graph opcional para /o y /q.
 * Asset v2 conservado por si WhatsApp pierde el favicon al quitar og:image.
 */
export const CUSTOMER_OG_IMAGE_SIZE = 200 as const;
/** v2: círculo con transparencia; sin cuadrado negro ni fondo blanco. */
export const CUSTOMER_OG_IMAGE_PATH = '/images/og/farmafacil-og-v2-200.png';
export const CUSTOMER_OG_IMAGE_TYPE = 'image/png';

/**
 * Experimento STAGING (08/12): sin og:image / twitter:image en /o y /q
 * para que WhatsApp muestre solo el favicon circular junto al dominio.
 * Si WA elimina favicon o la preview, volver a `true` (versión 6afc78e).
 */
export const CUSTOMER_OG_INCLUDE_IMAGE = false;

/** Nº de pedido tal cual en BD (conserva ceros: 0208). */
export function formatCustomerOrderRef(displayNumber: string): string {
  const raw = String(displayNumber ?? '').trim();
  return raw || '—';
}

export function customerOgImageAbsoluteUrl(
  env: NodeJS.ProcessEnv = process.env
): string {
  const base = publicFacingAppBaseUrl(env).replace(/\/$/, '');
  return `${base}${CUSTOMER_OG_IMAGE_PATH}`;
}

export function customerLinkOgImages(
  env: NodeJS.ProcessEnv = process.env
): NonNullable<NonNullable<Metadata['openGraph']>['images']> {
  const url = customerOgImageAbsoluteUrl(env);
  return [
    {
      url,
      width: CUSTOMER_OG_IMAGE_SIZE,
      height: CUSTOMER_OG_IMAGE_SIZE,
      type: CUSTOMER_OG_IMAGE_TYPE,
      alt: 'FarmaFácil',
    },
  ];
}

/** Bloque común: noindex, sin heredar panel staff, card summary (no large). */
export function buildCustomerLinkMetadataBase(input: {
  title: string;
  description: string;
  env?: NodeJS.ProcessEnv;
}): Metadata {
  const env = input.env ?? process.env;
  const includeImage = CUSTOMER_OG_INCLUDE_IMAGE;
  const images = includeImage ? customerLinkOgImages(env) : [];
  const imageUrl = includeImage ? customerOgImageAbsoluteUrl(env) : undefined;

  return {
    title: input.title,
    description: input.description,
    robots: { index: false, follow: false, nocache: true },
    referrer: 'no-referrer',
    openGraph: {
      type: 'website',
      siteName: 'FarmaFácil',
      title: input.title,
      description: input.description,
      // Array vacío: anula la imagen del layout raíz (panel / logo 512).
      images,
    },
    twitter: {
      card: 'summary',
      title: input.title,
      description: input.description,
      ...(imageUrl ? { images: [imageUrl] } : { images: [] }),
    },
  };
}
