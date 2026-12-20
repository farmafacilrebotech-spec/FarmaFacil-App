import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function withTs(specifier) {
  if (specifier.endsWith('.ts') || specifier.endsWith('.js') || specifier.endsWith('.mjs')) {
    return specifier;
  }
  const asTs = `${specifier}.ts`;
  return existsSync(fileURLToPath(asTs)) ? asTs : specifier;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const mapped = pathToFileURL(join(root, specifier.slice(2))).href;
    return nextResolve(withTs(mapped), context);
  }
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    context.parentURL
  ) {
    const mapped = new URL(specifier, context.parentURL).href;
    return nextResolve(withTs(mapped), context);
  }
  return nextResolve(specifier, context);
}
