import type { Metadata } from 'next';

import {
  buildCustomerLinkMetadataBase,
  formatCustomerOrderRef,
} from './customer-link-og.ts';
import { isExpressQuoteAwaitingDecision } from './public-quote-display.ts';
import type { PublicQuoteState } from './public-quote-map.ts';

export type PublicQuoteOgVariant =
  | 'express_pending'
  | 'ordinary_valuation'
  | 'resolved_consult'
  | 'invalid';

export const PUBLIC_QUOTE_OG_INVALID_TITLE = 'FarmaFácil';
export const PUBLIC_QUOTE_OG_INVALID_DESCRIPTION =
  'Este enlace de farmacia no está disponible. Solicita uno nuevo en el mostrador si lo necesitas.';

const EXPRESS_PENDING_DESCRIPTION =
  'Tu farmacia ha preparado tu presupuesto. Revísalo y confirma si estás de acuerdo.';
const ORDINARY_DESCRIPTION =
  'Consulta la valoración realizada por tu farmacia.';
const RESOLVED_DESCRIPTION =
  'Consulta el estado de la valoración o presupuesto de tu farmacia.';

const RESOLVED_STATES = new Set<PublicQuoteState>([
  'accepted',
  'rejected',
  'expired',
  'stale_version',
  'cancelled',
]);

/**
 * Clasifica la vista previa WhatsApp de /q según estado efectivo.
 * A expreso pendiente · B valoración ordinaria · C resuelto · D inválido.
 */
export function resolvePublicQuoteOgVariant(input: {
  ok: boolean;
  quoteState?: PublicQuoteState;
  canDecide?: boolean;
  requiresDecision?: boolean | null;
}): PublicQuoteOgVariant {
  if (!input.ok) return 'invalid';
  const state = input.quoteState;
  const canDecide = input.canDecide === true;
  if (state && isExpressQuoteAwaitingDecision(state, canDecide)) {
    return 'express_pending';
  }
  if (state && RESOLVED_STATES.has(state)) {
    return 'resolved_consult';
  }
  // Ordinario (requires_decision=false) u order_in_progress / order_closed.
  if (input.requiresDecision === false || !canDecide) {
    return 'ordinary_valuation';
  }
  return 'ordinary_valuation';
}

export function buildPublicQuoteOgCopy(input: {
  variant: PublicQuoteOgVariant;
  displayNumber?: string | null;
}): { title: string; description: string } {
  if (input.variant === 'invalid') {
    return {
      title: PUBLIC_QUOTE_OG_INVALID_TITLE,
      description: PUBLIC_QUOTE_OG_INVALID_DESCRIPTION,
    };
  }

  const ref = formatCustomerOrderRef(input.displayNumber ?? '');
  const hasRef = Boolean(input.displayNumber?.trim());

  switch (input.variant) {
    case 'express_pending':
      return {
        title: hasRef
          ? `Acepta el presupuesto del pedido #${ref}`
          : 'Acepta el presupuesto de tu pedido',
        description: EXPRESS_PENDING_DESCRIPTION,
      };
    case 'ordinary_valuation':
      return {
        title: hasRef
          ? `Valoración del pedido #${ref}`
          : 'Valoración del pedido',
        description: ORDINARY_DESCRIPTION,
      };
    case 'resolved_consult':
      return {
        title: hasRef
          ? `Consulta del pedido #${ref}`
          : 'Consulta del pedido',
        description: RESOLVED_DESCRIPTION,
      };
    default:
      return {
        title: PUBLIC_QUOTE_OG_INVALID_TITLE,
        description: PUBLIC_QUOTE_OG_INVALID_DESCRIPTION,
      };
  }
}

/**
 * Metadatos de /q/[token]. Diferencia cliente vs panel staff.
 * Sin nombres, teléfonos, productos, importes ni token en el HTML.
 */
export function buildPublicQuoteMetadata(input: {
  ok: boolean;
  displayNumber?: string | null;
  quoteState?: PublicQuoteState;
  canDecide?: boolean;
  requiresDecision?: boolean | null;
  env?: NodeJS.ProcessEnv;
}): Metadata {
  const variant = resolvePublicQuoteOgVariant(input);
  const { title, description } = buildPublicQuoteOgCopy({
    variant,
    displayNumber: input.ok ? input.displayNumber : null,
  });
  return buildCustomerLinkMetadataBase({
    title,
    description,
    env: input.env,
  });
}
