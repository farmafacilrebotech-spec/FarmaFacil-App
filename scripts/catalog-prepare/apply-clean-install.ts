import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { authorizationPreamble, copySelect, EXCLUDED_TABLES, LOAD_PLAN } from '../../lib/catalog/authorized-load.ts';
import { PREPARED_ORDER } from '../../lib/catalog/prepared-migration.ts';

const CONTAINER = 'ff-cima-catalog-a1';
const SOURCE = 'farmafacil_cima_a1';
const TARGET = 'farmafacil_cima_prep_20261206';
const PHARMACY_PRODUCT = '11111111-1111-4111-8111-111111111111';

function dockerPsql(database: string, sql: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ff-prep-'));
  const file = join(dir, 'statement.sql');
  writeFileSync(file, sql);
  const remote = `/tmp/${database}-statement.sql`;
  const copied = spawnSync('docker', ['cp', file, `${CONTAINER}:${remote}`], { encoding: 'utf8' });
  if (copied.status !== 0) throw new Error(copied.stderr || copied.stdout);
  const ran = spawnSync(
    'docker',
    ['exec', CONTAINER, 'psql', '-U', 'postgres', '-d', database, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-F', '|', '-f', remote],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  rmSync(dir, { recursive: true, force: true });
  spawnSync('docker', ['exec', CONTAINER, 'rm', '-f', remote]);
  if (ran.status !== 0) {
    throw new Error((ran.stderr || ran.stdout).slice(-4000));
  }
  return ran.stdout.trim();
}

function query(database: string, sql: string): string {
  return dockerPsql(database, sql);
}

function columns(database: string, table: string): string[] {
  const text = query(
    database,
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = '${table}'
     order by ordinal_position;`
  );
  return text.split('\n').map((line) => line.trim()).filter(Boolean);
}

function snapshot(database: string): string {
  return query(
    database,
    `select
       (select count(*) from public.ff_catalog_commercial_refs),
       (select count(*) from public.ff_master_catalog_products),
       (select count(*) from public.ff_catalog_import_review_rows),
       (select count(*) from public.ff_catalog_commercial_refs where publication_status = 'published');`
  );
}

function loadTable(table: string, selectSql: string, conflict: string, replaceUnusedCodes: boolean): void {
  const file = `/tmp/ff-prep-${table}.bin`;
  query(SOURCE, `copy (${selectSql}) to '${file}' with (format binary);`);
  const replace = replaceUnusedCodes
    ? `delete from public.${table} target
       where not exists (select 1 from public.ff_catalog_identifiers child where child.source_id = target.id)
         and not exists (select 1 from public.ff_catalog_source_payloads child where child.source_id = target.id)
         and not exists (select 1 from public.ff_catalog_source_facts child where child.source_id = target.id)
         and exists (
           select 1 from stage incoming
           where incoming.code = target.code and incoming.id is distinct from target.id
         );`
    : '';
  query(
    TARGET,
    `create temp table stage (like public.${table} including defaults);
     copy stage from '${file}' with (format binary);
     ${replace}
     insert into public.${table}
     select * from stage
     on conflict ${conflict} do nothing;
     drop table stage;`
  );
  spawnSync('docker', ['exec', CONTAINER, 'rm', '-f', file]);
}

function installSchema(): void {
  const parts = [
    readFileSync(join(process.cwd(), 'scripts/catalog-prepare/prerequisite-stub.sql'), 'utf8'),
    authorizationPreamble(TARGET),
  ];
  for (const filename of PREPARED_ORDER) {
    parts.push(readFileSync(join(process.cwd(), 'supabase/prepared/catalog-master', filename), 'utf8'));
  }
  query(TARGET, parts.join('\n'));
}

function loadAuthorized(): void {
  for (const item of LOAD_PLAN) {
    const sourceColumns = columns(SOURCE, item.table);
    const targetColumns = columns(TARGET, item.table);
    if (sourceColumns.join(',') !== targetColumns.join(',')) {
      throw new Error(`column_mismatch ${item.table}`);
    }
    const selectSql = copySelect(sourceColumns, item.table, {
      sourceCodes: 'sourceCodes' in item ? item.sourceCodes : undefined,
      where: 'where' in item ? item.where : undefined,
      nullColumns: 'nullColumns' in item ? item.nullColumns : undefined,
    });
    loadTable(item.table, selectSql, item.conflict, 'replaceUnusedCodes' in item && item.replaceUnusedCodes === true);
  }
}

function verify(): string {
  return query(
    TARGET,
    `select
       (select count(*) from public.ff_catalog_commercial_refs where regulatory_class in ('PRESCRIPTION', 'OTC')),
       (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'SNS_ACCESSORY'),
       (select count(*) from public.ff_master_catalog_products),
       (select count(*) from public.ff_catalog_commercial_refs where publication_status = 'published'),
       (select count(*) from public.ff_catalog_sync_schedules where enabled),
       (select auto_on_authorized::text from public.ff_catalog_intelligence_settings),
       (select count(*) from public.ff_catalog_media),
       (select count(*) from public.ff_catalog_intelligence_dictionary),
       (select count(*) from public.pharmacy_products),
       (select count(*) from pg_class
         where relname in (
           'ff_catalog_commercial_refs',
           'ff_catalog_intelligence_jobs',
           'ff_catalog_universal_imports'
         ) and relrowsecurity),
       (select md5(string_agg(id || '|' || generic_product_type, ',' order by id)) from public.ff_master_catalog_products);`
  );
}

function assertExcluded(): void {
  const list = EXCLUDED_TABLES.map((table) => `'${table}'`).join(', ');
  query(
    TARGET,
    `do $$
     declare
       item text;
       n bigint;
     begin
       foreach item in array array[${list}] loop
         if to_regclass('public.' || item) is null then
           if item <> 'ff_isolated_staff_accounts' then
             raise exception 'missing_excluded_table %', item;
           end if;
         else
           execute format('select count(*) from public.%I', item) into n;
           if n <> 0 then
             raise exception 'excluded_rows % %', item, n;
           end if;
         end if;
       end loop;
     end $$;`
  );
}

function proveGenericTypesStay(): void {
  const before = query(
    TARGET,
    `select md5(string_agg(id || '|' || generic_product_type, ',' order by id))
     from public.ff_master_catalog_products;`
  );
  const file = '/tmp/ff-prep-ff_master_catalog_products.bin';
  const sourceColumns = columns(SOURCE, 'ff_master_catalog_products');
  query(SOURCE, `copy (${copySelect(sourceColumns, 'ff_master_catalog_products')}) to '${file}' with (format binary);`);
  query(
    TARGET,
    `begin;
     update public.ff_master_catalog_products
     set generic_product_type = 'NO SOBRESCRIBIR'
     where id = (select id from public.ff_master_catalog_products order by id limit 1);
     create temp table stage (like public.ff_master_catalog_products including defaults);
     copy stage from '${file}' with (format binary);
     insert into public.ff_master_catalog_products
     select * from stage
     on conflict (id) do nothing;
     do $guard$
     begin
       if (select count(*) from public.ff_master_catalog_products
           where generic_product_type = 'NO SOBRESCRIBIR') <> 1 then
         raise exception 'generic_types_not_preserved';
       end if;
     end
     $guard$;
     rollback;`
  );
  const after = query(
    TARGET,
    `select md5(string_agg(id || '|' || generic_product_type, ',' order by id))
     from public.ff_master_catalog_products;`
  );
  spawnSync('docker', ['exec', CONTAINER, 'rm', '-f', file]);
  if (before !== after) throw new Error('generic_types_not_preserved');
}

function dropTarget(): void {
  if (TARGET === SOURCE || !/^farmafacil_cima_prep_[0-9]{8}$/.test(TARGET)) {
    throw new Error('catalog_prepared_refuse_drop');
  }
  query(
    'postgres',
    `select pg_terminate_backend(pid) from pg_stat_activity
     where datname = '${TARGET}' and pid <> pg_backend_pid();
     drop database if exists ${TARGET};`
  );
}

function main(): void {
  const sourceBefore = snapshot(SOURCE);
  dropTarget();
  query('postgres', `create database ${TARGET};`);
  try {
    installSchema();
    query(TARGET, `insert into public.pharmacy_products (id) values ('${PHARMACY_PRODUCT}');`);
    loadAuthorized();
    const first = verify();
    const sourceChecksum = query(
      SOURCE,
      `select md5(string_agg(id || '|' || generic_product_type, ',' order by id))
       from public.ff_master_catalog_products;`
    );
    proveGenericTypesStay();
    loadAuthorized();
    const second = verify();
    const sourceAfter = snapshot(SOURCE);
    if (first !== second) throw new Error(`not_idempotent\n${first}\n${second}`);
    if (sourceBefore !== sourceAfter) throw new Error(`source_changed\n${sourceBefore}\n${sourceAfter}`);
    const fields = first.split('|');
    if (fields[0] !== '42096' || fields[1] !== '4675' || fields[2] !== '100') {
      throw new Error(`unexpected_counts ${first}`);
    }
    if (fields[3] !== '0' || fields[4] !== '0' || fields[5] !== 'false' || fields[6] !== '0' || fields[7] !== '0') {
      throw new Error(`safety_counts ${first}`);
    }
    if (fields[8] !== '1') throw new Error(`pharmacy_product_lost ${first}`);
    if (fields[9] !== '3') throw new Error(`rls_missing ${first}`);
    if (fields[10] !== sourceChecksum) throw new Error('generic_checksum_mismatch');
    assertExcluded();
    console.log(`PASS ${first}`);
    console.log(`SOURCE ${sourceBefore}`);
  } finally {
    dropTarget();
  }
}

main();
