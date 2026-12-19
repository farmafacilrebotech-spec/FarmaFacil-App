import type { Metadata } from 'next';

import {
  buildCustomerLinkMetadataBase,
  formatCustomerOrderRef,
} from './customer-link-og.ts';

export const PUBLIC_ORDER_OG_DESCRIPTION =
  'Consulta el estado de tu pedido y cuándo puedes recogerlo en tu farmacia.';

export const PUBLIC_ORDER_OG_GENERIC_TITLE = 'FarmaFácil · Seguimiento de pedido';

/** Compat: ruta de imagen canónica de enlaces cliente (200×200, v2 + alfa). */
export const PUBLIC_ORDER_OG_IMAGE_PATH = '/images/og/farmafacil-og-v2-200.png';

export function publicOrderOgTitle(displayNumber: string | null | undefined): string {
  const ref = displayNumber ? formatCustomerOrderRef(displayNumber) : null;
  if (!ref || ref === '—') return PUBLIC_ORDER_OG_GENERIC_TITLE;
  return `Seguimiento del pedido #${ref}`;
}

/**
 * Metadatos de /o/[token] (seguimiento público).
 * Solo displayNumber del token válido; sin PII, productos ni importes.
 */
export function buildPublicOrderMetadata(input?: {
  displayNumber?: string | null;
  env?: NodeJS.ProcessEnv;
}): Metadata {
  const title = publicOrderOgTitle(input?.displayNumber);
  return buildCustomerLinkMetadataBase({
    title,
    description: PUBLIC_ORDER_OG_DESCRIPTION,
    env: input?.env,
  });
}

/** @deprecated usar buildPublicOrderMetadata({ displayNumber }) */
export const PUBLIC_ORDER_OG_TITLE = PUBLIC_ORDER_OG_GENERIC_TITLE;
