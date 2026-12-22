import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  isolatedStaffFixture,
  PREPARED_ORDER,
  prepareMigration,
  syntheticDictionaryFixture,
  withoutIsolatedStaff,
} from '../../lib/catalog/prepared-migration.ts';

const migrations = join(process.cwd(), 'supabase/migrations');
const output = join(process.cwd(), 'supabase/prepared/catalog-master');
mkdirSync(join(output, 'fixtures'), { recursive: true });

let staff = '';
for (const filename of PREPARED_ORDER) {
  const original = readFileSync(join(migrations, filename), 'utf8');
  const extracted = withoutIsolatedStaff(original).staffSql;
  if (extracted) staff = extracted;
  writeFileSync(join(output, filename), prepareMigration(filename, original));
}
if (!staff) throw new Error('catalog_prepared_staff_missing');
writeFileSync(join(output, 'fixtures/isolated-staff.sql'), isolatedStaffFixture(staff));
writeFileSync(join(output, 'fixtures/synthetic-dictionary.sql'), syntheticDictionaryFixture());
writeFileSync(
  join(output, 'ORDEN.txt'),
  `${PREPARED_ORDER.join('\n')}\n`
);
console.log(`preparadas ${PREPARED_ORDER.length} migraciones en ${dirname(join(output, 'ORDEN.txt'))}`);
