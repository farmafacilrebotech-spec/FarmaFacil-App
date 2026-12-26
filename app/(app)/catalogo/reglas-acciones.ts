'use server';

import { revalidatePath } from 'next/cache';

import type { RuleScope, RuleStatus } from '@/lib/catalog/correction-rules';
import { decideRule, proposeRule } from '@/lib/catalog/correction-store';
import { requireIsolatedSuperAdmin } from '@/lib/catalog/isolated-access';

const MESSAGES: Record<string, string> = {
  classification_forbidden: 'Solo el SuperAdmin puede gestionar las reglas.',
  classification_category_not_official: 'La corrección no tiene una categoría oficial. No se puede crear una regla.',
  classification_scope_value_required: 'Falta el dato del alcance: gama, marca o laboratorio.',
  classification_condition_required: 'Indica qué palabras debe contener el nombre del producto.',
  classification_reason_required: 'Una regla general necesita un motivo.',
  classification_rule_transition: 'La regla ya ha cambiado de estado. Recarga la página.',
};

async function run(action: (profileId: string) => Promise<void>) {
  const access = await requireIsolatedSuperAdmin();
  if (access.status !== 'authorized') return { ok: false as const, error: MESSAGES.classification_forbidden! };
  try {
    await action(access.staff.profile_id);
    revalidatePath('/catalogo/taxonomia/reglas');
    return { ok: true as const };
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    return { ok: false as const, error: MESSAGES[code] ?? 'No se pudo guardar el cambio.' };
  }
}

export async function proposeRuleAction(input: {
  correctionId: string; scope: RuleScope; range: string; condition: string; reason: string;
}) {
  return run((profileId) => proposeRule(profileId, input));
}

export async function decideRuleAction(input: { id: string; status: RuleStatus; reason: string }) {
  return run((profileId) => decideRule(profileId, input));
}
