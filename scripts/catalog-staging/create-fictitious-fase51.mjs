#!/usr/bin/env node
/**
 * Crea en STAGING un catálogo ficticio nuevo para la fase 5.1.
 * No autoriza IA. No llama a OpenAI. No toca Sweet, Hefame, Dermmia, Maestro ni farmacias.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnv(path) {
  const out = {};
  if (!existsSync(path)) throw new Error('Falta .env.staging.local');
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

const env = loadEnv(resolve('.env.staging.local'));
if (env.FF_SUPABASE_TARGET !== 'staging') throw new Error('FF_SUPABASE_TARGET debe ser staging');
if ((env.DATABASE_URL || '').includes('gsnohwsvjxpjfcsstnfd')) throw new Error('DATABASE_URL apunta a producción');
if (!(env.DATABASE_URL || '').includes('dazfdcjscnpfvhcyjddt')) throw new Error('DATABASE_URL no es STAGING');
for (const [key, value] of Object.entries(env)) {
  if (process.env[key] == null) process.env[key] = value;
}
process.env.FF_SUPABASE_TARGET = 'staging';

const { createDocumentaryImport, processDocumentaryChunk } = await import('../../lib/catalog/doc-import/store.ts');

const PROFILE = '27d68289-8ba0-42c8-a1ab-60925b8ab544';
const fileName = 'catalogo-ficticio-fase51.csv';
const csv = readFileSync(resolve('docs/entregas/2026-12-23-autorizacion-ia-fase51', fileName));
const created = await createDocumentaryImport(PROFILE, {
  sourceName: 'Laboratorio ficticio fase 51',
  providerType: 'laboratory',
  laboratory: 'Lab Ficticio',
  brand: 'MarcaFicticia',
  catalogOn: '2026-12-23',
  edition: '2026-fase-51',
  documentType: 'catalog',
  rights: 'unreviewed',
  imageRights: 'unreviewed',
  scope: '',
  expiresOn: '',
  fileName,
  fileBytes: csv,
  mimeType: 'text/csv',
  actorName: 'SuperAdmin STAGING',
  maxEur: 0.1,
  aiAuthorized: false,
  layout: {
    mode: 'incomplete',
    maxEur: 0.1,
    acceptEstimate: true,
  },
});
if (created.reused) {
  console.log(JSON.stringify({ reused: true, id: created.id }));
  process.exit(0);
}
const processed = await processDocumentaryChunk(PROFILE, created.id);
console.log(JSON.stringify({
  id: created.id,
  reused: created.reused,
  status: processed.status,
  ai: processed.ai,
  presentations: processed.summary?.presentations ?? processed.summary?.detected ?? null,
}, null, 2));
