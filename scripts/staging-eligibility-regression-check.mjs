#!/usr/bin/env node
/**
 * Regresión elegibilidad 142/143 en STAGING (solo lectura).
 *
 *   node scripts/staging-eligibility-regression-check.mjs
 */
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const psql = resolve(root, 'scripts/staging-psql.mjs');

function runSql(sql) {
  const r = spawnSync(process.execPath, [psql, '-c', sql], {
    cwd: root,
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    console.error(r.stdout || '');
    console.error(r.stderr || '');
    process.exit(r.status || 1);
  }
  return r.stdout;
}

const out = runSql(`
WITH aurelia AS (
  SELECT p.id AS pharmacy_id
  FROM public.pharmacies p
  LEFT JOIN public.pharmacy_settings ps ON ps.pharmacy_id = p.id
  WHERE COALESCE(NULLIF(btrim(ps.visible_name), ''), p.name) ILIKE '%aurelia%'
  LIMIT 1
)
SELECT
  (SELECT count(*)::int
     FROM public.pharmacy_products pp
     JOIN aurelia a ON a.pharmacy_id = pp.pharmacy_id
    WHERE pp.is_active
      AND pp.name ILIKE '%ALOCARE%EFG%'
      AND public.ff_public_catalog_product_eligible_v1(
            pp.name, pp.category, COALESCE(pp.classification_status::text, '')
          )
  ) AS alocare_still_eligible,
  (SELECT count(*)::int
     FROM public.pharmacy_products pp
     JOIN aurelia a ON a.pharmacy_id = pp.pharmacy_id
    WHERE pp.is_active
      AND pp.name ILIKE '%ALOCARE%EFG%'
      AND NOT public.ff_public_catalog_product_eligible_v1(
            pp.name, pp.category, COALESCE(pp.classification_status::text, '')
          )
  ) AS alocare_excluded,
  (SELECT count(*)::int
     FROM public.pharmacy_products pp
     JOIN aurelia a ON a.pharmacy_id = pp.pharmacy_id
    WHERE pp.is_active
      AND (pp.sku ILIKE 'QA-AUR-%' OR pp.name ILIKE 'QA-AUR-%')
      AND public.ff_public_catalog_product_eligible_v1(
            pp.name, pp.category, COALESCE(pp.classification_status::text, '')
          )
  ) AS qa_eligible,
  (SELECT position('ff_public_catalog_product_eligible_v1' in pg_get_functiondef(p.oid)) > 0
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'ff_kiosk_create_order_v1'
    LIMIT 1
  ) AS kiosk_create_has_eligible_guard,
  (SELECT position('ff_public_catalog_product_eligible_v1' in pg_get_functiondef(p.oid)) > 0
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'ff_public_catalog_create_request_v1'
    LIMIT 1
  ) AS qr_create_has_eligible_guard;
`);

console.log(out);

const nums = [...out.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1]));
// Expect row: alocare_still_eligible | alocare_excluded | qa_eligible | kiosk | qr
const dataLine = out
  .split('\n')
  .map((l) => l.trim())
  .find((l) => /^\d+\s*\|/.test(l));
if (!dataLine) {
  console.error('[eligibility-regression] FAIL: no data row');
  process.exit(1);
}
const cols = dataLine.split('|').map((c) => c.trim());
const alocareStill = Number(cols[0]);
const alocareExcluded = Number(cols[1]);
const qaEligible = Number(cols[2]);
const kioskGuard = cols[3] === 't';
const qrGuard = cols[4] === 't';

let failed = false;
if (alocareStill !== 0) {
  console.error(`[eligibility-regression] FAIL: ALOCARE still eligible=${alocareStill}`);
  failed = true;
}
if (alocareExcluded < 1) {
  console.error('[eligibility-regression] FAIL: no ALOCARE excluded rows found');
  failed = true;
}
if (!kioskGuard || !qrGuard) {
  console.error(
    `[eligibility-regression] FAIL: guards kiosk=${kioskGuard} qr=${qrGuard}`
  );
  failed = true;
}
if (failed) process.exit(1);

console.log(
  `[eligibility-regression] OK alocare_excluded=${alocareExcluded} qa_eligible=${qaEligible} kiosk_guard=${kioskGuard} qr_guard=${qrGuard}`
);
void nums;
