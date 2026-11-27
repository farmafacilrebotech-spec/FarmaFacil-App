/**
 * Carga efectos y accesorios en alta en farmafacil_cima_a1.
 * Uso: node --experimental-strip-types scripts/catalog-a1-isolated/import-nomenclator-accessories.ts --limit 50
 * Sin --limit carga el lote completo. La segunda ejecución reutiliza los UUID.
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

import {
  decideNomenclatorRow,
  NOMENCLATOR_EDITION,
  type NomenclatorRawRow,
} from '../../lib/catalog/nomenclator-accessory.ts';

const workbook = process.env.NOMENCLATOR_XLS ?? '/tmp/ff-b0-nom.xls';
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg >= 0 ? Number(process.argv[limitArg + 1]) : null;
if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
  throw new Error('limit_invalid');
}

const extracted = spawnSync(
  'python3',
  ['scripts/catalog-a1-isolated/read-nomenclator-xls.py', workbook],
  {
    cwd: process.cwd(),
    env: { ...process.env, PYTHONPATH: process.env.PYTHONPATH ?? '/tmp/ffpy' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }
);
if (extracted.status !== 0) {
  throw new Error(extracted.stderr || 'nomenclator_read_failed');
}

const records = [];
const skipped = { medicine: 0, not_active: 0, incomplete: 0, cn_format: 0 };
for (const line of extracted.stdout.split('\n')) {
  if (!line.trim()) continue;
  const decision = decideNomenclatorRow(JSON.parse(line) as NomenclatorRawRow);
  if (!decision.include) {
    skipped[decision.reason] += 1;
    continue;
  }
  records.push(decision.record);
}
records.sort((a, b) => a.cn.localeCompare(b.cn));
const selected = limit === null ? records : records.slice(0, limit);

function isoDate(value: string): string {
  const slash = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (slash) return `${slash[3]}-${slash[2]}-${slash[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return '';
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

const header = [
  'cn',
  'official_name',
  'generic_name',
  'laboratory_code',
  'laboratory_name',
  'listed_on',
  'contribution',
  'pvp',
  'reference_price',
];
const csv = [
  header.join(','),
  ...selected.map((row) =>
    [
      row.cn,
      row.officialName,
      row.genericName,
      row.laboratoryCode,
      row.laboratoryName,
      isoDate(row.listedOn),
      row.financingNotPharmacyPrice.beneficiaryContribution,
      row.financingNotPharmacyPrice.pvpWithVat,
      row.financingNotPharmacyPrice.referencePrice,
    ]
      .map(csvCell)
      .join(',')
  ),
].join('\n');

writeFileSync('/tmp/ff-b11-accessories.csv', csv);
const copied = spawnSync('docker', [
  'cp',
  '/tmp/ff-b11-accessories.csv',
  'ff-cima-catalog-a1:/tmp/ff-b11-accessories.csv',
]);
if (copied.status !== 0) throw new Error(copied.stderr?.toString() || 'docker_cp_failed');

const sql = `
begin;
create temporary table tmp_nomenclator_accessory (
  cn text,
  official_name text,
  generic_name text,
  laboratory_code text,
  laboratory_name text,
  listed_on text,
  contribution text,
  pvp text,
  reference_price text
);
\\copy tmp_nomenclator_accessory from '/tmp/ff-b11-accessories.csv' with (format csv, header true)
select public.ff_catalog_register_nomenclator_accessory(
  cn,
  official_name,
  generic_name,
  laboratory_code,
  laboratory_name,
  nullif(listed_on, '')::date,
  contribution,
  pvp,
  reference_price,
  '${NOMENCLATOR_EDITION}'
) from tmp_nomenclator_accessory;
commit;
`;

const loaded = spawnSync(
  'docker',
  ['exec', '-i', 'ff-cima-catalog-a1', 'psql', '-U', 'postgres', '-d', 'farmafacil_cima_a1', '-v', 'ON_ERROR_STOP=1', '-q'],
  { input: sql, encoding: 'utf8' }
);
if (loaded.status !== 0) {
  process.stderr.write(loaded.stderr || loaded.stdout || '');
  throw new Error('nomenclator_import_failed');
}

const summary = spawnSync(
  'docker',
  [
    'exec',
    'ff-cima-catalog-a1',
    'psql',
    '-U',
    'postgres',
    '-d',
    'farmafacil_cima_a1',
    '-At',
    '-c',
    "select regulatory_class || ' ' || count(*) from public.ff_catalog_commercial_refs group by 1 order by 1",
  ],
  { encoding: 'utf8' }
);

process.stdout.write(
  `${JSON.stringify(
    {
      eligible: records.length,
      sent: selected.length,
      skipped,
      classes: (summary.stdout || '').trim(),
    },
    null,
    2
  )}\n`
);
