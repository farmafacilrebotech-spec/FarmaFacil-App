/**
 * Carga el cuerpo de un manual del Centro de ayuda.
 * Preferencia: módulo embebido en el bundle (fiable en Vercel/NFT).
 * Fallback: fs bajo docs/ (desarrollo local).
 */

import { readFile } from 'fs/promises';
import path from 'path';

import { HELP_DOC_BODY as bodyCliente } from './bodies/manual-cliente';
import { HELP_DOC_BODY as bodyFarmacia } from './bodies/manual-farmacia';
import { HELP_DOC_BODY as bodySaTotal } from './bodies/manual-sa-total';

const EMBEDDED: Record<string, string> = {
  'manual-farmacia': bodyFarmacia,
  'manual-cliente': bodyCliente,
  'manual-sa-total': bodySaTotal,
};

export async function loadHelpDocBody(input: {
  docId: string;
  repoPath: string;
}): Promise<{ ok: true; body: string; source: 'embedded' | 'fs' } | { ok: false }> {
  const embedded = EMBEDDED[input.docId];
  if (typeof embedded === 'string' && embedded.length > 0) {
    return { ok: true, body: embedded, source: 'embedded' };
  }

  if (!input.repoPath.startsWith('docs/')) {
    return { ok: false };
  }

  const candidates = [
    path.join(process.cwd(), input.repoPath),
    path.join(process.cwd(), '..', input.repoPath),
  ];
  for (const abs of candidates) {
    try {
      const body = await readFile(abs, 'utf8');
      if (body.trim()) return { ok: true, body, source: 'fs' };
    } catch {
      /* try next */
    }
  }
  return { ok: false };
}
