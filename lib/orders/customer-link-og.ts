import type { Metadata } from 'next';

import { publicFacingAppBaseUrl } from '../auth/public-facing-app-url.ts';

/**
 * Miniatura Open Graph para enlaces de cliente (/o, /q).
 * Cuadrada y ligera: evita el logo 512 (WhatsApp lo trata como imagen grande).
 * Tamaños generados: 96, 128, 200. Primario 200 (compromiso WA / peso).
 *
 * Nota: WhatsApp decide el layout final; `twitter:card=summary` + imagen
 * cuadrada pequeña es la mejor señal para miniatura a la izquierda.
 */
export const CUSTOMER_OG_IMAGE_SIZE = 200 as const;
export const CUSTOMER_OG_IMAGE_PATH = `/images/og/farmafacil-og-${CUSTOMER_OG_IMAGE_SIZE}.png`;
export const CUSTOMER_OG_IMAGE_TYPE = 'image/png';

export const CUSTOMER_OG_IMAGE_CANDIDATES = [
  '/images/og/farmafacil-og-96.png',
  '/images/og/farmafacil-og-128.png',
  '/images/og/farmafacil-og-200.png',
] as const;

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
  const images = customerLinkOgImages(env);
  const imageUrl = customerOgImageAbsoluteUrl(env);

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
      images,
    },
    twitter: {
      card: 'summary',
      title: input.title,
      description: input.description,
      images: [imageUrl],
    },
  };
}
