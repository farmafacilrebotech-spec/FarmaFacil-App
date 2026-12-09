/**
 * Acceso tolerante a server actions de presupuestos que pueden no estar
 * exportadas todavía en `quote-actions.ts` (edición de borrador, duplicar,
 * revisión, borrado). Si falta una acción, la UI deshabilita el control y
 * nunca simula el resultado.
 *
 * Contrato esperado (todas devuelven `{ ok: true, ... } | { ok: false, error }`):
 * - updateCommercialQuoteDraftAction({ quoteId, ...camposDeSaveCommercialQuoteAction })
 *     → { ok: true, quoteId, referenceCode }
 * - duplicateCommercialQuoteAction({ quoteId })
 *     → { ok: true, quoteId, referenceCode }
 * - createCommercialQuoteRevisionAction({ quoteId })
 *     → { ok: true, quoteId, referenceCode }
 * - deleteCommercialQuoteDraftAction({ quoteId })
 *     → { ok: true }
 */
import * as quoteActions from '@/app/(app)/tarifas/quote-actions';

export type OptionalQuoteActionName =
  | 'updateCommercialQuoteDraftAction'
  | 'duplicateCommercialQuoteAction'
  | 'createCommercialQuoteRevisionAction'
  | 'deleteCommercialQuoteDraftAction';

export type OptionalQuoteActionResult =
  | ({ ok: true; quoteId?: string; referenceCode?: string } & Record<
      string,
      unknown
    >)
  | { ok: false; error: string; code?: string };

export type OptionalQuoteAction = (
  input: Record<string, unknown>
) => Promise<OptionalQuoteActionResult>;

export function getOptionalQuoteAction(
  name: OptionalQuoteActionName
): OptionalQuoteAction | null {
  const candidate = (quoteActions as unknown as Record<string, unknown>)[name];
  return typeof candidate === 'function'
    ? (candidate as OptionalQuoteAction)
    : null;
}
