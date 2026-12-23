#!/usr/bin/env node
/**
 * Carga un catálogo ficticio en STAGING y lo analiza sin confirmar.
 * No publica. No toca Hefame, producción ni farmacias.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.env.FF_SUPABASE_TARGET = process.env.FF_SUPABASE_TARGET || 'staging';

const { createDocumentaryImport, processDocumentaryChunk } = await import('../../lib/catalog/doc-import/store.ts');

const csv = readFileSync(resolve('docs/entregas/2026-12-23-importador-ia/catalogo-ficticio.csv'));
const created = await createDocumentaryImport('27d68289-8ba0-42c8-a1ab-60925b8ab544', {
  sourceName: 'Laboratorio ficticio de prueba',
  providerType: 'laboratory',
  laboratory: 'Lab Ficticio',
  brand: 'MarcaFicticia',
  catalogOn: '2026-12-23',
  edition: '2026-prueba',
  documentType: 'catalog',
  rights: 'unreviewed',
  imageRights: 'unreviewed',
  scope: 'Uso interno del Maestro',
  expiresOn: '',
  fileName: 'catalogo-ficticio.csv',
  fileBytes: csv,
  mimeType: 'text/csv',
  actorName: 'SuperAdmin STAGING',
  maxEur: 0.5,
});
const processed = created.reused
  ? { status: 'reused' }
  : await processDocumentaryChunk('27d68289-8ba0-42c8-a1ab-60925b8ab544', created.id);
console.log(JSON.stringify({ id: created.id, reused: created.reused, processed }, null, 2));
