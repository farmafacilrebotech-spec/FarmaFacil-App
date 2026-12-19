import { MASTER_CATEGORY_PROPOSALS } from '../catalog/master-category-index.ts';
import { resolveCategoryLabel } from '../catalog/taxonomy.ts';
import {
  findEquivalence,
  type CategoryEquivalence,
} from './import-equivalences.ts';

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function officialName(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  const resolved = resolveCategoryLabel(raw);
  if (!resolved?.isCommercial) return null;
  return resolved.name;
}

function fromMaster(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  return MASTER_CATEGORY_PROPOSALS[fold(raw)] ?? null;
}

/**
 * Categoría oficial propuesta, sin preguntar.
 * Orden: categoría ya reconocida, equivalencia guardada, maestro.
 */
export function proposeImportCategory(input: {
  category?: string | null;
  sourceFamily?: string | null;
  sourceSubfamily?: string | null;
  name?: string | null;
  equivalences?: readonly CategoryEquivalence[];
}): string | null {
  const direct = officialName(input.category);
  if (direct) return direct;

  const family = input.sourceFamily?.trim() || null;
  const subfamily = input.sourceSubfamily?.trim() || null;
  if (family && input.equivalences?.length) {
    const saved = findEquivalence(family, subfamily, input.equivalences);
    const fromSaved = officialName(saved?.categoryName);
    if (fromSaved) return fromSaved;
  }

  return (
    fromMaster(input.category) ??
    fromMaster(subfamily) ??
    fromMaster(family) ??
    fromMaster(input.name) ??
    officialName(family)
  );
}
