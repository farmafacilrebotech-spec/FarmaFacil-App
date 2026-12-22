import assert from 'node:assert/strict';
import test from 'node:test';

import {
  authorizationPreamble,
  copySelect,
  EXCLUDED_TABLES,
  LOAD_PLAN,
} from './authorized-load.ts';

test('la carga autorizada no arrastra pruebas, Hefame ni fotos sin derechos', () => {
  const media = LOAD_PLAN.find((item) => item.table === 'ff_catalog_media');
  assert.equal(media && 'where' in media ? media.where : '', "license_status = 'commercial_cleared'");
  assert.equal(EXCLUDED_TABLES.includes('ff_catalog_import_review_rows'), true);
  assert.equal(EXCLUDED_TABLES.includes('ff_catalog_intelligence_dictionary'), true);
  assert.equal(LOAD_PLAN.some((item) => item.table === 'ff_catalog_universal_imports'), false);
  const alerts = copySelect(
    ['id', 'source_id', 'run_id', 'summary'],
    'ff_catalog_regulatory_alerts',
    { sourceCodes: ['cima', 'nomenclator_sns'], nullColumns: ['run_id'] }
  );
  assert.equal(alerts.includes('null::uuid as run_id'), true);
  assert.equal(alerts.includes('hefame'), false);
  assert.throws(() => authorizationPreamble('farmafacil_cima_a1'));
  assert.equal(authorizationPreamble('farmafacil_cima_prep_20261206').includes('preparado'), true);
});
