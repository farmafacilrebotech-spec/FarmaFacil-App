#!/usr/bin/env node
/**
 * Crea en STAGING dos importaciones ficticias de 10 productos.
 * No procesa IA en local. No confirma. No toca Sweet, Hefame, Maestro ni farmacias.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.FF_SUPABASE_TARGET = process.env.FF_SUPABASE_TARGET || 'staging';

const { createDocumentaryImport } = await import('../../lib/catalog/doc-import/store.ts');

const PROFILE = '27d68289-8ba0-42c8-a1ab-60925b8ab544';
const dir = resolve('docs/entregas/2026-12-23-validacion-ia-catalogo');
const zip = readFileSync(resolve(dir, 'fotos-ficticio-ia-10.zip'));

async function createOne(fileName, mode) {
  const csv = readFileSync(resolve(dir, fileName));
  return createDocumentaryImport(PROFILE, {
    sourceName: 'Laboratorio ficticio de prueba IA',
    providerType: 'laboratory',
    laboratory: 'Lab Ficticio',
    brand: 'MarcaFicticia',
    catalogOn: '2026-12-23',
    edition: '2026-prueba-ia',
    documentType: 'catalog',
    rights: 'unreviewed',
    imageRights: 'unreviewed',
    scope: 'Uso interno del Maestro',
    expiresOn: '',
    fileName,
    fileBytes: csv,
    mimeType: 'text/csv',
    zipName: 'fotos-ficticio-ia-10.zip',
    zipBytes: zip,
    actorName: 'SuperAdmin STAGING',
    maxEur: mode === 'ai' ? 0.1 : null,
    layout: {
      mode,
      maxEur: mode === 'ai' ? 0.1 : null,
      acceptEstimate: mode === 'ai',
    },
  });
}

const conventional = await createOne('catalogo-ficticio-ia-10-convencional.csv', 'conventional');
const ai = await createOne('catalogo-ficticio-ia-10.csv', 'ai');
console.log(JSON.stringify({ conventional, ai }, null, 2));
