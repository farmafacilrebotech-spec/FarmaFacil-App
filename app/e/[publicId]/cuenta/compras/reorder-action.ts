'use server';

import { createClient } from '@/lib/supabase/server';
import { requireCustomerForPublicId } from '@/lib/customer/require-customer';
import { isProductExcludedFromPublicCatalog } from '@/lib/catalog/public-catalog-eligibility';
import { nameLooksLikeRxMedicine } from '@/lib/catalog/public-catalog-eligibility';

export type ReorderCheckResult =
  | {
      ok: true;
      product: {
        id: string;
        name: string;
        brand: string | null;
        category: string | null;
        subcategory: string | null;
        pharmacyPublicId: string;
      };
    }
  | {
      ok: false;
      code:
        | 'invalid'
        | 'not_found'
        | 'product_not_found'
        | 'not_eligible'
        | 'unavailable'
        | 'error';
      message: string;
      reason?: string;
    };

/**
 * Valida en servidor que el producto sigue siendo solicitables en el catálogo
 * de la farmacia de origen (por productId + publicId). Sin precios.
 */
export async function checkReorderProductAction(input: {
  contextPublicId: string;
  pharmacyPublicId: string;
  productId: string;
}): Promise<ReorderCheckResult> {
  const contextPublicId = String(input.contextPublicId ?? '').trim();
  const pharmacyPublicId = String(input.pharmacyPublicId ?? '')
    .trim()
    .toLowerCase();
  const productId = String(input.productId ?? '').trim();

  if (!contextPublicId || !pharmacyPublicId || !productId) {
    return {
      ok: false,
      code: 'invalid',
      message: 'Datos incompletos para volver a solicitar.',
    };
  }

  await requireCustomerForPublicId(contextPublicId);

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    'ff_public_catalog_product_for_reorder_v1',
    {
      p_public_id: pharmacyPublicId,
      p_product_id: productId,
    }
  );

  if (error) {
    console.error('[reorder] rpc', error.code, error.message);
    return {
      ok: false,
      code: 'error',
      message: 'No se ha podido comprobar el producto. Inténtalo de nuevo.',
    };
  }

  const payload =
    data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  const status = String(payload?.status ?? '');

  if (status === 'ok' && payload?.product) {
    const p = payload.product as Record<string, unknown>;
    const name = String(p.name ?? '').trim();
    const brand =
      p.brand != null && String(p.brand).trim() !== ''
        ? String(p.brand)
        : null;
    const category =
      p.category != null && String(p.category).trim() !== ''
        ? String(p.category)
        : null;
    // Defensa en profundidad (app): mismas reglas que catálogo público.
    if (
      isProductExcludedFromPublicCatalog({
        name,
        category,
        classificationStatus: null,
      }) ||
      nameLooksLikeRxMedicine(name)
    ) {
      return {
        ok: false,
        code: 'not_eligible',
        message:
          'Este producto no se puede solicitar online desde el historial.',
        reason: 'excluded_or_medicine',
      };
    }
    return {
      ok: true,
      product: {
        id: String(p.id ?? productId),
        name,
        brand,
        category,
        subcategory:
          p.subcategory != null && String(p.subcategory).trim() !== ''
            ? String(p.subcategory)
            : null,
        pharmacyPublicId: String(p.pharmacyPublicId ?? pharmacyPublicId)
          .trim()
          .toLowerCase(),
      },
    };
  }

  if (status === 'not_eligible') {
    const reason = String(payload?.reason ?? '');
    if (reason === 'unavailable') {
      return {
        ok: false,
        code: 'unavailable',
        message:
          'Este producto no está disponible ahora en el catálogo de la farmacia.',
        reason,
      };
    }
    return {
      ok: false,
      code: 'not_eligible',
      message:
        reason === 'excluded_or_medicine'
          ? 'Este producto no se puede solicitar online desde el historial.'
          : 'Este producto ya no forma parte del catálogo elegible.',
      reason,
    };
  }

  if (status === 'product_not_found') {
    return {
      ok: false,
      code: 'product_not_found',
      message:
        'Este producto ya no está en el catálogo de la farmacia de origen.',
    };
  }

  if (status === 'not_found') {
    return {
      ok: false,
      code: 'not_found',
      message: 'No se encuentra el acceso a la farmacia de origen.',
    };
  }

  return {
    ok: false,
    code: 'error',
    message: 'No se ha podido comprobar el producto.',
  };
}
