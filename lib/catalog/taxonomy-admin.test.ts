import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(new URL('../../supabase/migrations/193_catalog_taxonomy_expandable_v1.sql', import.meta.url), 'utf8');
const down = readFileSync(new URL('../../supabase/proposed/193_catalog_taxonomy_expandable_v1.down.sql', import.meta.url), 'utf8');

test('193 no inserta las subcategorías propuestas y exige autorización de STAGING', () => {
  assert.match(sql, /staging-autorizado/);
  assert.doesNotMatch(sql, /Cuidado antiedad/);
  assert.doesNotMatch(sql, /Complementos para el cabello/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /ff_taxonomy_propose_v1/);
  assert.match(sql, /taxonomy_materialize_requires_fictitious_test/);
});

test('la reversión de 193 no borra categorías ni FF-GEN', () => {
  assert.doesNotMatch(down, /drop table if exists public.ff_catalog_categories/);
  assert.doesNotMatch(down, /ff_master_catalog_products/);
  assert.match(down, /drop table if exists public.ff_catalog_taxonomy_proposals/);
});
