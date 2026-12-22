import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  buildPagePath,
  capPhase,
  initialCheckpoint,
  markEmpty,
  markPage,
  nextPhase,
  restartPhase,
  type ImportCheckpoint,
  type ImportPhaseKind,
} from '../lib/cima/checkpoint.ts';
import { CimaClient, cimaPaths, createLimiter, parseList } from '../lib/cima/client.ts';
import {
  mapMedicine,
  mapNote,
  mapNotes,
  mapPresentation,
  mapSupply,
  type CimaApplyItem,
} from '../lib/cima/map.ts';

const CONTAINER = 'ff-cima-catalog-a1';
const DATABASE = 'farmafacil_cima_a1';
const HOST_PORT = '127.0.0.1:54540';
const WORKTREE = 'FarmaFacil-App-catalogo-maestro-cima';
const LOG = '/tmp/cima-a2-import.log';

type RunRow = {
  id: string;
  status: string;
  checkpoint: ImportCheckpoint;
  stats: Record<string, unknown>;
};

type MappedBatch = {
  items: CimaApplyItem[];
  errors: Array<{ key: string | null; message: string; detail: Record<string, unknown> }>;
};

function log(message: string): void {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  try {
    appendFileSync(LOG, `${line}\n`);
  } catch {
    // El progreso principal queda en la salida del proceso.
  }
}

function assertUuid(value: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error('invalid_run_id');
  }
}

function assertPhase(value: string): void {
  if (!/^[a-z0-9-]{1,64}$/.test(value)) throw new Error('invalid_phase');
}

function b64(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

function runProcess(command: string, args: string[], input?: string): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    if (input) child.stdin.write(input);
    child.stdin.end();
  });
}

async function psql(sql: string): Promise<string> {
  const result = await runProcess(
    'docker',
    ['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-d', DATABASE, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-q'],
    sql,
  );
  if (result.code !== 0) {
    throw new Error((result.stderr || result.stdout || 'psql_failed').trim());
  }
  return result.stdout.trim();
}

async function assertIsolated(): Promise<void> {
  if (!process.cwd().endsWith(WORKTREE)) throw new Error('wrong_worktree');
  const port = await runProcess('docker', ['port', CONTAINER, '5432']);
  if (port.code !== 0 || !port.stdout.includes(HOST_PORT)) {
    throw new Error(`isolated_port_mismatch:${port.stdout.trim()}`);
  }
  const db = await psql('select current_database();');
  if (db !== DATABASE) throw new Error(`isolated_database_mismatch:${db}`);
  const shared = await psql(
    "select current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)';",
  );
  if (shared === 't') throw new Error('isolated_database_is_shared');
}

async function applyMigration(): Promise<void> {
  for (const name of ['108_catalog_cima_import_v1.sql', '109_catalog_cima_error_resolution_v1.sql']) {
    const sql = readFileSync(fileURLToPath(new URL(`../supabase/migrations/${name}`, import.meta.url)), 'utf8');
    await psql(sql);
  }
}

async function finishPage(
  runId: string,
  items: unknown[],
  errors: unknown[],
  checkpoint: ImportCheckpoint,
  phase: string,
): Promise<Record<string, number>> {
  assertUuid(runId);
  assertPhase(phase);
  const sql = `select public.ff_catalog_cima_finish_page(
    '${runId}'::uuid,
    convert_from(decode('${b64(items)}', 'base64'), 'utf8')::jsonb,
    convert_from(decode('${b64(errors)}', 'base64'), 'utf8')::jsonb,
    convert_from(decode('${b64(checkpoint)}', 'base64'), 'utf8')::jsonb,
    '${phase}'
  );`;
  return JSON.parse(await psql(sql)) as Record<string, number>;
}

async function createRun(mode: string, checkpoint: ImportCheckpoint): Promise<string> {
  const stats = {
    mode,
    refInserted: 0,
    refUpdated: 0,
    refUnchanged: 0,
    medicineInserted: 0,
    medicineUpdated: 0,
    medicineUnchanged: 0,
    supplyInserted: 0,
    supplyUnchanged: 0,
    noteInserted: 0,
    noteUnchanged: 0,
    rejected: 0,
    conflicts: 0,
    fetched: 0,
  };
  const id = await psql(`insert into public.ff_catalog_import_runs (source_code, status, checkpoint, stats)
    values (
      'cima',
      'running',
      convert_from(decode('${b64(checkpoint)}', 'base64'), 'utf8')::jsonb,
      convert_from(decode('${b64(stats)}', 'base64'), 'utf8')::jsonb
    )
    returning id::text;`);
  assertUuid(id);
  return id;
}

async function findOpenRun(): Promise<RunRow | null> {
  const raw = await psql(`select coalesce(json_agg(row_to_json(t)), '[]'::json)::text
    from (
      select id, status, checkpoint, stats
      from public.ff_catalog_import_runs
      where status in ('running', 'interrupted')
      order by started_at desc
      limit 1
    ) t;`);
  const rows = JSON.parse(raw) as RunRow[];
  return rows[0] ?? null;
}

async function loadRun(id: string): Promise<RunRow> {
  assertUuid(id);
  const raw = await psql(`select row_to_json(t)::text from (
    select id, status, checkpoint, stats
    from public.ff_catalog_import_runs
    where id = '${id}'::uuid
  ) t;`);
  return JSON.parse(raw) as RunRow;
}

async function markStatus(id: string, status: 'running' | 'completed' | 'failed' | 'interrupted', lastError?: string): Promise<void> {
  assertUuid(id);
  const safeError = lastError && /^[A-Za-z0-9_.:-]{1,180}$/.test(lastError) ? lastError : lastError ? 'unclassified_error' : '';
  const errorSql = safeError ? `, last_error = '${safeError}'` : '';
  const finished = status === 'running' ? 'null' : 'now()';
  await psql(`update public.ff_catalog_import_runs
    set status = '${status}', finished_at = ${finished}${errorSql}
    where id = '${id}'::uuid;`);
}

function mapRows(kind: ImportPhaseKind, rows: Array<Record<string, unknown>>, recetaByMedicine: Map<string, boolean | null>): MappedBatch {
  const items: CimaApplyItem[] = [];
  const errors: MappedBatch['errors'] = [];
  for (const row of rows) {
    const nregistro = typeof row.nregistro === 'string' ? row.nregistro : null;
    const result =
      kind === 'medicine'
        ? mapMedicine(row)
        : kind === 'presentation'
          ? mapPresentation(row, nregistro ? (recetaByMedicine.get(nregistro) ?? null) : null)
          : mapSupply(row);
    if (result.ok) items.push(result.item);
    else errors.push({ key: result.key, message: result.reason, detail: { nregistro, cn: row.cn ?? null } });
  }
  return { items, errors };
}

async function loadRecetaMap(): Promise<Map<string, boolean | null>> {
  const raw = await psql(
    "select nregistro || E'\\t' || coalesce(receta::text, '') from public.ff_catalog_medicines order by nregistro;",
  );
  const map = new Map<string, boolean | null>();
  if (!raw) return map;
  for (const line of raw.split('\n')) {
    const [nregistro, receta] = line.split('\t');
    if (!nregistro) continue;
    map.set(nregistro, receta === 'true' ? true : receta === 'false' ? false : null);
  }
  return map;
}

function guardRejectRatio(stats: Record<string, number>): void {
  const fetched = stats.fetched ?? 0;
  const rejected = stats.rejected ?? 0;
  if (fetched >= 200 && rejected / fetched > 0.01) {
    throw new Error(`reject_ratio:${rejected}/${fetched}`);
  }
}

async function repairAncientDates(runId: string, checkpoint: ImportCheckpoint, client: CimaClient): Promise<void> {
  const raw = await psql(`select coalesce(json_agg(json_build_object('key', external_key, 'phase', phase)), '[]'::json)::text
    from (
      select distinct external_key, phase
      from public.ff_catalog_import_errors
      where message like 'time zone%'
        and external_key is not null
    ) errors;`);
  const rows = JSON.parse(raw) as Array<{ key: string; phase: string }>;
  if (rows.length === 0) return;
  const batch: MappedBatch = { items: [], errors: [] };
  for (const row of rows) {
    const presentation = row.phase.startsWith('presentations');
    const response = await client.get(presentation ? cimaPaths.presentation(row.key) : cimaPaths.medicine(row.key));
    if (response.status !== 200) {
      batch.errors.push({ key: row.key, message: 'repair_missing', detail: { phase: row.phase } });
      continue;
    }
    const mapped = presentation ? mapPresentation(response.body, null) : mapMedicine(response.body);
    if (mapped.ok) batch.items.push(mapped.item);
    else batch.errors.push({ key: row.key, message: mapped.reason, detail: { phase: row.phase } });
  }
  const rank = { medicine: 0, presentation: 1, supply: 2, note: 3 };
  batch.items.sort((left, right) => rank[left.kind] - rank[right.kind]);
  await finishPage(runId, batch.items, batch.errors, checkpoint, 'repair');
  log(`CIMA repaired ancient dates items=${batch.items.length} pending=${batch.errors.length}`);
}

async function importSupplySnapshot(
  runId: string,
  checkpoint: ImportCheckpoint,
  client: CimaClient,
  phase: { id: string; path: string },
): Promise<ImportCheckpoint> {
  const union = new Map<string, Record<string, unknown>>();
  const observations: number[] = [];
  let consistentRows: Record<string, unknown>[] | null = null;
  for (let pass = 1; pass <= 3 && !consistentRows; pass += 1) {
    const seen = new Map<string, Record<string, unknown>>();
    const passTotals: number[] = [];
    let page = 1;
    let declared: number | null = null;
    let covered = 0;
    let short = false;
    while (page <= 15) {
      const response = await client.get(buildPagePath(phase.path, page));
      if (response.status === 204) {
        short = true;
        break;
      }
      const list = parseList(response.body);
      passTotals.push(list.totalFilas);
      declared = declared ?? list.totalFilas;
      for (const row of list.resultados) {
        const cn = typeof row.cn === 'string' && row.cn ? row.cn : `row:${page}:${seen.size}`;
        seen.set(cn, row);
      }
      covered += list.resultados.length;
      if (list.resultados.length === 0 || list.resultados.length < list.tamanioPagina) {
        short = true;
        break;
      }
      page += 1;
    }
    observations.push(...passTotals);
    for (const [cn, row] of seen) union.set(cn, row);
    const stable = declared != null && passTotals.every((total) => total === declared) && short && covered === declared;
    log(
      `CIMA supply pass=${pass} rows=${covered} unique=${seen.size} declared=${declared ?? 'null'} totals=${passTotals.join(',') || 'none'} stable=${stable}`,
    );
    if (stable) consistentRows = [...seen.values()];
  }
  const rows = consistentRows ?? [...union.values()];
  const mapped = mapRows('supply', rows, new Map());
  for (let offset = 0; offset < mapped.items.length; offset += 200) {
    const errors = offset === 0 ? mapped.errors : [];
    await finishPage(runId, mapped.items.slice(offset, offset + 200), errors, checkpoint, phase.id);
  }
  if (mapped.items.length === 0) {
    await finishPage(runId, [], mapped.errors, checkpoint, phase.id);
  }
  const declaredMax = observations.length ? Math.max(...observations) : rows.length;
  checkpoint = {
    ...checkpoint,
    phases: checkpoint.phases.map((item) =>
      item.id === phase.id
        ? { ...item, done: true, expected: rows.length, fetched: rows.length, nextPage: 1 }
        : item,
    ),
  };
  await finishPage(runId, [], [], checkpoint, phase.id);
  log(
    `CIMA supply snapshot unique=${rows.length} declaredMax=${declaredMax} observations=${observations.join(',') || 'none'} consistent=${consistentRows != null}`,
  );
  return checkpoint;
}

async function importLists(
  runId: string,
  checkpoint: ImportCheckpoint,
  client: CimaClient,
  stopAfterPages?: number,
): Promise<ImportCheckpoint> {
  let processedPages = 0;
  let supplyRestarts = 0;
  let recetaByMedicine = await loadRecetaMap();
  while (true) {
    if (stopAfterPages != null && processedPages >= stopAfterPages) {
      await finishPage(runId, [], [], checkpoint, 'pause');
      await markStatus(runId, 'interrupted', 'drill_pause');
      log(`CIMA paused run=${runId} pages=${processedPages}`);
      return checkpoint;
    }
    const phase = nextPhase(checkpoint);
    if (!phase) return checkpoint;
    if (phase.kind === 'supply') {
      checkpoint = await importSupplySnapshot(runId, checkpoint, client, phase);
      continue;
    }
    if (phase.kind === 'presentation') recetaByMedicine = await loadRecetaMap();
    const response = await client.get(buildPagePath(phase.path, phase.nextPage));
    if (response.status === 204) {
      checkpoint = markEmpty(checkpoint, phase.id);
      await finishPage(runId, [], [], checkpoint, phase.id);
      log(`CIMA empty phase=${phase.id}`);
      continue;
    }
    const list = parseList(response.body);
    const mapped = mapRows(phase.kind, list.resultados, recetaByMedicine);
    if (list.resultados.length > 0 && mapped.items.length === 0) {
      throw new Error(`page_all_rejected:${phase.id}:${phase.nextPage}`);
    }
    try {
      checkpoint = capPhase(
        markPage(checkpoint, phase.id, {
          page: phase.nextPage,
          pageSize: list.tamanioPagina,
          rowCount: list.resultados.length,
          totalFilas: list.totalFilas,
        }),
        phase.id,
      );
    } catch (error) {
      if (
        phase.kind === 'supply' &&
        error instanceof Error &&
        error.message === 'total_changed_mid_phase' &&
        supplyRestarts < 3
      ) {
        supplyRestarts += 1;
        checkpoint = restartPhase(checkpoint, phase.id);
        await finishPage(runId, [], [], checkpoint, phase.id);
        log(
          `CIMA supply total moved from ${phase.expected ?? 'null'} to ${list.totalFilas}; restart=${supplyRestarts} checkpoint=${phase.id}:1`,
        );
        continue;
      }
      throw error;
    }
    const stats = await finishPage(runId, mapped.items, mapped.errors, checkpoint, phase.id);
    guardRejectRatio(stats);
    processedPages += 1;
    const current = checkpoint.phases.find((item) => item.id === phase.id);
    const expected = current?.expected ?? list.totalFilas;
    const percent = expected > 0 ? (((current?.fetched ?? 0) / expected) * 100).toFixed(1) : '0.0';
    log(
      `CIMA phase=${phase.id} page=${phase.nextPage} rows=${list.resultados.length} expected=${list.totalFilas} fetched=${current?.fetched ?? 0} percent=${percent} refs=${stats.refInserted}/${stats.refUpdated}/${stats.refUnchanged} rejected=${stats.rejected} checkpoint=${phase.id}:${(current?.nextPage ?? phase.nextPage)}`,
    );
  }
}

async function importNotes(runId: string, checkpoint: ImportCheckpoint, client: CimaClient): Promise<ImportCheckpoint> {
  if (checkpoint.notesDone) return checkpoint;
  const raw = await psql(
    'select nregistro from public.ff_catalog_medicines where has_safety_notes is true order by nregistro;',
  );
  const ids = raw ? raw.split('\n').filter(Boolean) : [];
  const pending = checkpoint.notesCursor ? ids.filter((id) => id > checkpoint.notesCursor!) : ids;
  log(`CIMA notes pending=${pending.length}`);
  const limit = createLimiter(2);
  let items: CimaApplyItem[] = [];
  let errors: MappedBatch['errors'] = [];
  let consecutive = 0;
  for (const nregistro of pending) {
    try {
      const response = await limit(() => client.get(cimaPaths.notes(nregistro)));
      consecutive = 0;
      if (response.status === 200 && Array.isArray(response.body)) {
        for (const note of mapNotes(nregistro, response.body)) {
          if (note.ok) items.push(note.item);
          else errors.push({ key: nregistro, message: note.reason, detail: {} });
        }
      } else if (response.status !== 204) {
        errors.push({ key: nregistro, message: 'notes_unexpected', detail: { status: response.status } });
      }
      checkpoint = { ...checkpoint, notesCursor: nregistro };
    } catch (error) {
      consecutive += 1;
      errors.push({ key: nregistro, message: error instanceof Error ? 'notes_fetch_failed' : 'notes_fetch_failed', detail: {} });
      if (consecutive >= 8 || (error instanceof Error && error.message === 'aborted')) {
        await finishPage(runId, items, errors, checkpoint, 'notes');
        throw new Error('notes_interrupted');
      }
    }
    if (items.length >= 20 || errors.length >= 20) {
      await finishPage(runId, items, errors, checkpoint, 'notes');
      items = [];
      errors = [];
    }
  }
  checkpoint = { ...checkpoint, notesDone: true };
  await finishPage(runId, items, errors, checkpoint, 'notes');
  return checkpoint;
}

async function importDetails(runId: string, checkpoint: ImportCheckpoint, client: CimaClient): Promise<ImportCheckpoint> {
  if (checkpoint.detailDone) return checkpoint;
  const raw = await psql('select nregistro from public.ff_catalog_medicines order by nregistro;');
  const ids = raw ? raw.split('\n').filter(Boolean) : [];
  const pending = checkpoint.detailCursor ? ids.filter((id) => id > checkpoint.detailCursor!) : ids;
  log(`CIMA details pending=${pending.length}`);
  const limit = createLimiter(2);
  let items: CimaApplyItem[] = [];
  let errors: MappedBatch['errors'] = [];
  let consecutive = 0;
  let seen = 0;
  for (const nregistro of pending) {
    try {
      const response = await limit(() => client.get(cimaPaths.medicine(nregistro)));
      consecutive = 0;
      if (response.status === 200) {
        const mapped = mapMedicine(response.body);
        if (mapped.ok) items.push(mapped.item);
        else errors.push({ key: nregistro, message: mapped.reason, detail: {} });
      } else {
        errors.push({ key: nregistro, message: 'detail_empty', detail: {} });
      }
      checkpoint = { ...checkpoint, detailCursor: nregistro };
    } catch (error) {
      consecutive += 1;
      errors.push({ key: nregistro, message: 'detail_fetch_failed', detail: {} });
      if (consecutive >= 8 || (error instanceof Error && error.message === 'aborted')) {
        await finishPage(runId, items, errors, checkpoint, 'details');
        throw new Error('details_interrupted');
      }
    }
    seen += 1;
    if (items.length >= 10 || errors.length >= 10) {
      const stats = await finishPage(runId, items, errors, checkpoint, 'details');
      if (seen % 100 < 10) log(`CIMA details cursor=${nregistro} remaining=${pending.length - seen} rejected=${stats.rejected}`);
      items = [];
      errors = [];
    }
  }
  checkpoint = { ...checkpoint, detailDone: true };
  await finishPage(runId, items, errors, checkpoint, 'details');
  return checkpoint;
}

function assertPagination(checkpoint: ImportCheckpoint): void {
  for (const phase of checkpoint.phases) {
    if (!phase.done) throw new Error(`phase_not_done:${phase.id}`);
    if (phase.pageLimit == null && phase.expected != null && phase.fetched !== phase.expected) {
      throw new Error(`pagination_mismatch:${phase.id}:${phase.fetched}/${phase.expected}`);
    }
  }
}

async function identityHash(): Promise<string> {
  return psql(`select coalesce(md5(string_agg(value || ':' || commercial_ref_id::text, ',' order by value)), 'empty')
    from public.ff_catalog_identifiers
    where scheme = 'cn';`);
}

async function collectSample(client: CimaClient): Promise<{ batch: MappedBatch; probes: Record<string, number | string> }> {
  const batch: MappedBatch = { items: [], errors: [] };
  const fixed = ['42956', '42991', '47622', '69333', '05312001'];
  for (const nregistro of fixed) {
    const response = await client.get(cimaPaths.medicine(nregistro));
    if (response.status !== 200) throw new Error(`sample_missing:${nregistro}`);
    const medicine = mapMedicine(response.body);
    if (!medicine.ok) throw new Error(`${nregistro}:${medicine.reason}`);
    batch.items.push(medicine.item);
    const body = response.body as Record<string, unknown>;
    const presentations = Array.isArray(body.presentaciones) ? body.presentaciones : [];
    for (const presentation of presentations) {
      if (!presentation || typeof presentation !== 'object') continue;
      const cn = (presentation as Record<string, unknown>).cn;
      if (typeof cn !== 'string') continue;
      const detail = await client.get(cimaPaths.presentation(cn));
      if (detail.status !== 200) {
        batch.errors.push({ key: cn, message: 'presentation_detail_missing', detail: { nregistro } });
        continue;
      }
      const mapped = mapPresentation(detail.body, medicine.item.receta);
      if (mapped.ok) batch.items.push(mapped.item);
      else batch.errors.push({ key: cn, message: mapped.reason, detail: { nregistro } });
    }
  }

  const presentationCounts = new Map<string, number>();
  for (const item of batch.items) {
    if (item.kind === 'presentation' && item.nregistro) {
      presentationCounts.set(item.nregistro, (presentationCounts.get(item.nregistro) ?? 0) + 1);
    }
  }
  if (![...presentationCounts.values()].some((count) => count > 1)) {
    let found = false;
    for (const nombre of ['PARACETAMOL', 'IBUPROFENO', 'AMOXICILINA']) {
      const list = await client.get(cimaPaths.medicines({ nombre, comerc: '1', autorizados: '1' }));
      if (list.status !== 200) continue;
      const rows = parseList(list.body).resultados.slice(0, 8);
      for (const row of rows) {
        if (typeof row.nregistro !== 'string') continue;
        const detail = await client.get(cimaPaths.medicine(row.nregistro));
        if (detail.status !== 200) continue;
        const body = detail.body as Record<string, unknown>;
        const presentations = Array.isArray(body.presentaciones) ? body.presentaciones : [];
        if (presentations.length < 2) continue;
        const medicine = mapMedicine(detail.body);
        if (!medicine.ok) continue;
        batch.items.push(medicine.item);
        for (const presentation of presentations) {
          if (!presentation || typeof presentation !== 'object') continue;
          const cn = (presentation as Record<string, unknown>).cn;
          if (typeof cn !== 'string') continue;
          const full = await client.get(cimaPaths.presentation(cn));
          if (full.status !== 200) continue;
          const mapped = mapPresentation(full.body, medicine.item.receta);
          if (mapped.ok) batch.items.push(mapped.item);
        }
        found = true;
        break;
      }
      if (found) break;
    }
    if (!found) throw new Error('sample_multi_presentation_missing');
  }

  const page = await client.get(buildPagePath(cimaPaths.presentations({ comerc: '1' }), 1));
  if (page.status !== 200) throw new Error('sample_presentation_page_missing');
  const withoutPhoto = parseList(page.body).resultados.find((row) => !Array.isArray(row.fotos) || row.fotos.length === 0);
  if (!withoutPhoto || typeof withoutPhoto.cn !== 'string') throw new Error('sample_without_photo_missing');
  const withoutDetail = await client.get(cimaPaths.presentation(withoutPhoto.cn));
  if (withoutDetail.status === 200) {
    const mapped = mapPresentation(withoutDetail.body, null);
    if (mapped.ok) batch.items.push(mapped.item);
    else batch.errors.push({ key: withoutPhoto.cn, message: mapped.reason, detail: {} });
  }

  const supplyPage = await client.get(buildPagePath(cimaPaths.supply(), 1));
  if (supplyPage.status !== 200) throw new Error('sample_supply_missing');
  const supplyRow = parseList(supplyPage.body).resultados[0];
  if (!supplyRow || typeof supplyRow.cn !== 'string') throw new Error('sample_supply_row_missing');
  const supplyPresentation = await client.get(cimaPaths.presentation(supplyRow.cn));
  if (supplyPresentation.status === 200) {
    const mapped = mapPresentation(supplyPresentation.body, null);
    if (mapped.ok) batch.items.push(mapped.item);
  }
  const supply = mapSupply(supplyRow);
  if (supply.ok) batch.items.push(supply.item);
  else batch.errors.push({ key: supply.key, message: supply.reason, detail: {} });

  const laboratory = await client.get(cimaPaths.laboratories('CINFA'));
  let formsStatus: number | string = 'error';
  try {
    const forms = await client.get(cimaPaths.pharmaceuticalForms());
    formsStatus = forms.status;
  } catch (error) {
    formsStatus = error instanceof Error ? error.message : 'error';
  }
  const rank = { medicine: 0, presentation: 1, supply: 2, note: 3 };
  batch.items.sort((left, right) => rank[left.kind] - rank[right.kind]);
  return { batch, probes: { laboratory: laboratory.status, forms: formsStatus } };
}

async function sampleReport(): Promise<Record<string, number>> {
  const raw = await psql(`select json_build_object(
    'ffGen', (select count(*) from public.ff_master_catalog_products),
    'products', (select count(*) from public.pharmacy_products),
    'medicines', (select count(*) from public.ff_catalog_medicines),
    'refs', (select count(*) from public.ff_catalog_commercial_refs),
    'duplicateCn', (select count(*) from (
      select value from public.ff_catalog_identifiers where scheme = 'cn' group by value having count(*) > 1
    ) duplicates),
    'ean', (select count(*) from public.ff_catalog_identifiers where scheme in ('ean', 'gtin')),
    'flowAllowed', (select count(*) from public.ff_catalog_commercial_refs r where public.ff_catalog_commercial_flow_allowed(r.id)),
    'notInternal', (select count(*) from public.ff_catalog_commercial_refs where publication_status <> 'internal'),
    'grants', (select count(*) from public.ff_catalog_commercial_refs where legal_publication_grant),
    'visible', (select count(*) from public.ff_pharmacy_catalog_bindings where customer_visible),
    'bindings', (select count(*) from public.ff_pharmacy_catalog_bindings),
    'otc', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'OTC'),
    'prescription', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'PRESCRIPTION'),
    'unknownClass', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'UNKNOWN'),
    'suspended', (select count(*) from public.ff_catalog_medicines where authorization_status = 'suspended'),
    'revoked', (select count(*) from public.ff_catalog_medicines where authorization_status = 'revoked'),
    'suspendedCommercialized', (select count(*) from public.ff_catalog_medicines where authorization_status = 'suspended' and commercialization_status = 'commercialized'),
    'revokedCommercialized', (select count(*) from public.ff_catalog_medicines where authorization_status = 'revoked' and commercialization_status = 'commercialized'),
    'multi', (select count(*) from (
      select medicine_id from public.ff_catalog_commercial_refs where medicine_id is not null group by medicine_id having count(*) > 1
    ) grouped),
    'refsWithoutPhoto', (select count(*) from public.ff_catalog_commercial_refs r
      where not exists (
        select 1 from public.ff_catalog_media m
        where m.commercial_ref_id = r.id or m.medicine_id = r.medicine_id
      )),
    'supply', (select count(*) from public.ff_catalog_supply_issues),
    'mediaCleared', (select count(*) from public.ff_catalog_media where license_status <> 'not_commercially_cleared')
  )::text;`);
  return JSON.parse(raw) as Record<string, number>;
}

function assertSample(report: Record<string, number>): void {
  const expected: Array<[string, number, 'eq' | 'gt']> = [
    ['ffGen', 100, 'eq'],
    ['products', 0, 'eq'],
    ['duplicateCn', 0, 'eq'],
    ['ean', 0, 'eq'],
    ['flowAllowed', 0, 'eq'],
    ['notInternal', 0, 'eq'],
    ['grants', 0, 'eq'],
    ['visible', 0, 'eq'],
    ['bindings', 0, 'eq'],
    ['mediaCleared', 0, 'eq'],
    ['otc', 0, 'gt'],
    ['prescription', 0, 'gt'],
    ['suspended', 0, 'gt'],
    ['revoked', 0, 'gt'],
    ['suspendedCommercialized', 0, 'gt'],
    ['multi', 0, 'gt'],
    ['refsWithoutPhoto', 0, 'gt'],
    ['supply', 0, 'gt'],
  ];
  const failures = expected.filter(([key, value, op]) => (op === 'eq' ? report[key] !== value : (report[key] ?? 0) <= value));
  if (failures.length > 0) {
    throw new Error(`sample_failed:${failures.map(([key]) => key).join(',')}`);
  }
}

async function census(): Promise<void> {
  const raw = await psql(`select json_build_object(
    'database', current_database(),
    'ffGen', (select count(*) from public.ff_master_catalog_products),
    'products', (select count(*) from public.pharmacy_products),
    'medicines', (select count(*) from public.ff_catalog_medicines),
    'presentations', (select count(*) from public.ff_catalog_commercial_refs),
    'duplicateCn', (select count(*) from (
      select value from public.ff_catalog_identifiers where scheme = 'cn' group by value having count(*) > 1
    ) duplicates),
    'ean', (select count(*) from public.ff_catalog_identifiers where scheme in ('ean', 'gtin')),
    'flowAllowed', (select count(*) from public.ff_catalog_commercial_refs r where public.ff_catalog_commercial_flow_allowed(r.id)),
    'notInternal', (select count(*) from public.ff_catalog_commercial_refs where publication_status <> 'internal'),
    'grants', (select count(*) from public.ff_catalog_commercial_refs where legal_publication_grant),
    'bindings', (select count(*) from public.ff_pharmacy_catalog_bindings),
    'medicineOtc', (select count(*) from public.ff_catalog_medicines where receta is false),
    'medicinePrescription', (select count(*) from public.ff_catalog_medicines where receta is true),
    'medicineRecetaMissing', (select count(*) from public.ff_catalog_medicines where receta is null),
    'presentationOtc', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'OTC'),
    'presentationPrescription', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'PRESCRIPTION'),
    'presentationUnknown', (select count(*) from public.ff_catalog_commercial_refs where regulatory_class = 'UNKNOWN'),
    'authorizedCommercialized', (select count(*) from public.ff_catalog_commercial_refs where authorization_status = 'authorized' and commercialization_status = 'commercialized'),
    'suspendedOrRevoked', (select count(*) from public.ff_catalog_commercial_refs where authorization_status in ('suspended', 'revoked')),
    'notCommercialized', (select count(*) from public.ff_catalog_commercial_refs where commercialization_status = 'not_commercialized'),
    'medicineSuspended', (select count(*) from public.ff_catalog_medicines where authorization_status = 'suspended'),
    'medicineRevoked', (select count(*) from public.ff_catalog_medicines where authorization_status = 'revoked'),
    'medicineAuthorized', (select count(*) from public.ff_catalog_medicines where authorization_status = 'authorized'),
    'medicineNotCommercialized', (select count(*) from public.ff_catalog_medicines where commercialization_status = 'not_commercialized'),
    'supplyRefs', (select count(distinct commercial_ref_id) from public.ff_catalog_supply_issues),
    'refsWithPhoto', (select count(*) from public.ff_catalog_commercial_refs r where exists (
      select 1 from public.ff_catalog_media m where m.commercial_ref_id = r.id or m.medicine_id = r.medicine_id
    )),
    'refsWithoutPhoto', (select count(*) from public.ff_catalog_commercial_refs r where not exists (
      select 1 from public.ff_catalog_media m where m.commercial_ref_id = r.id or m.medicine_id = r.medicine_id
    )),
    'packPhotos', (select count(*) from public.ff_catalog_media where kind = 'materialas'),
    'formPhotos', (select count(*) from public.ff_catalog_media where kind = 'formafarmac'),
    'refsWithLeaflet', (select count(*) from public.ff_catalog_commercial_refs r join public.ff_catalog_medicines m on m.id = r.medicine_id where m.leaflet_url is not null),
    'refsWithTechnicalSheet', (select count(*) from public.ff_catalog_commercial_refs r join public.ff_catalog_medicines m on m.id = r.medicine_id where m.technical_sheet_url is not null),
    'medicinesWithAtc', (select count(*) from public.ff_catalog_medicines where atc_code is not null),
    'conflicts', (select count(*) from public.ff_catalog_conflicts where status = 'open'),
    'errors', (select count(*) from public.ff_catalog_import_errors),
    'payloads', (select count(*) from public.ff_catalog_source_payloads),
    'databaseBytes', pg_database_size(current_database()),
    'payloadBytes', pg_total_relation_size('public.ff_catalog_source_payloads'),
    'cnIdentity', (select coalesce(md5(string_agg(value || ':' || commercial_ref_id::text, ',' order by value)), 'empty')
      from public.ff_catalog_identifiers where scheme = 'cn')
  )::text;`);
  log(`CIMA census ${raw}`);
}

async function prepare(command: string): Promise<void> {
  await assertIsolated();
  await applyMigration();
  const open = await findOpenRun();
  if (open && command !== 'resume' && command !== 'report') {
    throw new Error(`resume_required:${open.id}:${open.status}`);
  }
}

async function runSample(client: CimaClient): Promise<void> {
  const checkpoint = initialCheckpoint();
  for (const phase of checkpoint.phases) phase.done = true;
  checkpoint.notesDone = true;
  checkpoint.detailDone = true;
  const runId = await createRun('sample', checkpoint);
  const collected = await collectSample(client);
  const stats = await finishPage(runId, collected.batch.items, collected.batch.errors, checkpoint, 'sample');
  await psql(`update public.ff_catalog_import_runs
    set stats = stats || convert_from(decode('${b64({ probes: collected.probes })}', 'base64'), 'utf8')::jsonb
    where id = '${runId}'::uuid;`);
  const report = await sampleReport();
  log(`CIMA sample run=${runId} stats=${JSON.stringify(stats)} report=${JSON.stringify(report)} probes=${JSON.stringify(collected.probes)}`);
  assertSample(report);
  await markStatus(runId, 'completed');
  log(`CIMA sample completed run=${runId}`);
}

async function runDrill(client: CimaClient, resumeExisting: boolean): Promise<void> {
  let run: RunRow;
  if (resumeExisting) {
    const open = await findOpenRun();
    if (!open) throw new Error('nothing_to_resume');
    await markStatus(open.id, 'running');
    run = await loadRun(open.id);
  } else {
    const checkpoint: ImportCheckpoint = {
      version: 1,
      phases: [
        {
          id: 'presentations-commercialized',
          path: 'presentaciones?comerc=1',
          kind: 'presentation',
          nextPage: 1,
          done: false,
          expected: null,
          fetched: 0,
          pageLimit: 2,
        },
      ],
      notesCursor: null,
      notesDone: true,
      detailCursor: null,
      detailDone: true,
    };
    const id = await createRun('drill', checkpoint);
    run = await loadRun(id);
  }
  const before = await identityHash();
  log(`CIMA drill start run=${run.id} hash=${before}`);
  const checkpoint = await importLists(run.id, run.checkpoint, client, resumeExisting ? undefined : 1);
  const after = await loadRun(run.id);
  if (after.status === 'interrupted') return;
  assertPagination(checkpoint);
  const mid = await identityHash();
  const beforeReplay = await loadRun(run.id);
  const replay = await client.get(buildPagePath(cimaPaths.presentations({ comerc: '1' }), 1));
  if (replay.status !== 200) throw new Error('drill_replay_failed');
  const receta = await loadRecetaMap();
  const mapped = mapRows('presentation', parseList(replay.body).resultados, receta);
  const stats = await finishPage(run.id, mapped.items, mapped.errors, checkpoint, 'presentations-commercialized');
  const finalHash = await identityHash();
  const insertedBefore = Number(beforeReplay.stats.refInserted ?? 0);
  const insertedDelta = (stats.refInserted ?? 0) - insertedBefore;
  if (mid !== finalHash || insertedDelta !== 0) {
    throw new Error(`drill_uuid_changed:${mid}:${finalHash}:${insertedDelta}`);
  }
  await markStatus(run.id, 'completed');
  log(`CIMA drill completed hash=${finalHash} replayInserted=${stats.refInserted} replayUnchanged=${stats.refUnchanged}`);
}

function completedCheckpoint(): ImportCheckpoint {
  const checkpoint = initialCheckpoint();
  for (const phase of checkpoint.phases) phase.done = true;
  checkpoint.notesDone = true;
  checkpoint.detailDone = true;
  return checkpoint;
}

function mapStoredPayload(
  entityType: string,
  entityKey: string,
  raw: unknown,
  recetaByMedicine: Map<string, boolean | null>,
): MappedBatch {
  const batch: MappedBatch = { items: [], errors: [] };
  const nregistro =
    raw && typeof raw === 'object' && !Array.isArray(raw) && typeof (raw as { nregistro?: unknown }).nregistro === 'string'
      ? (raw as { nregistro: string }).nregistro
      : null;
  const mapped =
    entityType === 'medicine'
      ? mapMedicine(raw)
      : entityType === 'presentation'
        ? mapPresentation(raw, nregistro ? (recetaByMedicine.get(nregistro) ?? null) : null)
        : entityType === 'supply'
          ? mapSupply(raw)
          : entityType === 'note'
            ? mapNote(entityKey.startsWith('note:') ? entityKey.slice(5, entityKey.lastIndexOf(':')) : '', raw)
            : { ok: false as const, reason: 'unknown_payload', key: entityKey };
  if (mapped.ok) batch.items.push(mapped.item);
  else batch.errors.push({ key: 'key' in mapped ? mapped.key : entityKey, message: mapped.reason, detail: { entityType } });
  return batch;
}

async function replayStored(): Promise<void> {
  const before = await identityHash();
  const total = Number(await psql('select count(*)::text from public.ff_catalog_source_payloads;'));
  const runId = await createRun('replay', completedCheckpoint());
  let cursor = '00000000-0000-0000-0000-000000000000';
  let seen = 0;
  let badBatches = 0;
  const started = Date.now();
  const recetaByMedicine = await loadRecetaMap();
  log(`CIMA replay start run=${runId} payloads=${total} hash=${before}`);
  while (true) {
    const raw = await psql(`select coalesce(json_agg(row_to_json(t)), '[]'::json)::text from (
      select id, entity_type, entity_key, payload
      from public.ff_catalog_source_payloads
      where id > '${cursor}'::uuid
      order by id
      limit 25
    ) t;`);
    const rows = JSON.parse(raw) as Array<{ id: string; entity_type: string; entity_key: string; payload: unknown }>;
    if (rows.length === 0) break;
    const items: CimaApplyItem[] = [];
    const errors: MappedBatch['errors'] = [];
    for (const row of rows) {
      const mapped = mapStoredPayload(row.entity_type, row.entity_key, row.payload, recetaByMedicine);
      items.push(...mapped.items);
      errors.push(...mapped.errors);
    }
    if (items.length === 0 && errors.length > 0) badBatches += 1;
    else badBatches = 0;
    if (badBatches >= 3) throw new Error('replay_repeated_rejections');
    cursor = rows[rows.length - 1]?.id ?? cursor;
    assertUuid(cursor);
    const stats = await finishPage(runId, items, errors, completedCheckpoint(), 'replay');
    seen += rows.length;
    const elapsed = Math.max(1, (Date.now() - started) / 1000);
    const speed = (seen / elapsed).toFixed(1);
    const pending = Math.max(0, total - seen);
    const percent = total === 0 ? 100 : ((seen / total) * 100).toFixed(1);
    if (seen % 500 < 25 || rows.length < 25) {
      log(`CIMA replay processed=${seen} pending=${pending} percent=${percent} errors=${stats.rejected} speed=${speed}/s checkpoint=${cursor}`);
    }
  }
  const after = await identityHash();
  const run = await loadRun(runId);
  const inserted = Number(run.stats.refInserted ?? 0);
  if (before !== after || inserted !== 0) {
    throw new Error(`replay_uuid_changed:${before}:${after}:${inserted}`);
  }
  await markStatus(runId, 'completed');
  log(`CIMA replay completed hash=${after} refs=${JSON.stringify({ inserted: run.stats.refInserted, updated: run.stats.refUpdated, unchanged: run.stats.refUnchanged })}`);
}

async function liveSample(client: CimaClient): Promise<void> {
  const raw = await psql(`select coalesce(json_agg(row_to_json(t)), '[]'::json)::text from (
    (select nregistro as key, 'medicine' as kind from public.ff_catalog_medicines where receta is false and authorization_status = 'authorized' order by nregistro limit 4)
    union all
    (select nregistro, 'medicine' from public.ff_catalog_medicines where receta is true and authorization_status = 'authorized' order by nregistro limit 4)
    union all
    (select nregistro, 'medicine' from public.ff_catalog_medicines where authorization_status = 'suspended' order by nregistro limit 2)
    union all
    (select nregistro, 'medicine' from public.ff_catalog_medicines where authorization_status = 'revoked' order by nregistro limit 2)
    union all
    (select i.value, 'presentation' from public.ff_catalog_identifiers i where i.scheme = 'cn' order by i.value limit 8)
  ) t;`);
  const rows = JSON.parse(raw) as Array<{ key: string; kind: string }>;
  const before = await identityHash();
  const runId = await createRun('live-sample', completedCheckpoint());
  const items: CimaApplyItem[] = [];
  const errors: MappedBatch['errors'] = [];
  for (const row of rows) {
    const response = await client.get(row.kind === 'presentation' ? cimaPaths.presentation(row.key) : cimaPaths.medicine(row.key));
    if (response.status !== 200) {
      errors.push({ key: row.key, message: 'live_sample_missing', detail: { kind: row.kind } });
      continue;
    }
    const mapped = row.kind === 'presentation' ? mapPresentation(response.body, null) : mapMedicine(response.body);
    if (mapped.ok) items.push(mapped.item);
    else errors.push({ key: row.key, message: mapped.reason, detail: { kind: row.kind } });
  }
  const stats = await finishPage(runId, items, errors, completedCheckpoint(), 'live-sample');
  const after = await identityHash();
  if (before !== after || Number(stats.refInserted ?? 0) !== 0) {
    throw new Error(`live_sample_uuid_changed:${before}:${after}`);
  }
  await markStatus(runId, 'completed');
  log(`CIMA live-sample completed calls=${rows.length} unchanged=${stats.refUnchanged} updated=${stats.refUpdated} medicineUnchanged=${stats.medicineUnchanged} rejected=${stats.rejected} hash=${after}`);
}

async function ensureCnBaseline(): Promise<void> {
  const exists = await psql("select (to_regclass('public.ff_catalog_a24_cn_baseline') is not null)::text;");
  if (exists === 't' || exists === 'true') return;
  await psql(`create table public.ff_catalog_a24_cn_baseline (
      value text primary key,
      commercial_ref_id uuid not null
    );
    insert into public.ff_catalog_a24_cn_baseline (value, commercial_ref_id)
    select value, commercial_ref_id
    from public.ff_catalog_identifiers
    where scheme = 'cn';`);
}

async function baselineDrift(): Promise<Record<string, number>> {
  const raw = await psql(`select json_build_object(
    'baseline', (select count(*) from public.ff_catalog_a24_cn_baseline),
    'changed', (select count(*) from public.ff_catalog_a24_cn_baseline b
      join public.ff_catalog_identifiers i on i.scheme = 'cn' and i.value = b.value
      where i.commercial_ref_id is distinct from b.commercial_ref_id),
    'missing', (select count(*) from public.ff_catalog_a24_cn_baseline b
      where not exists (
        select 1 from public.ff_catalog_identifiers i
        where i.scheme = 'cn' and i.value = b.value
      ))
  )::text;`);
  return JSON.parse(raw) as Record<string, number>;
}

function presentationCensusCheckpoint(): ImportCheckpoint {
  return {
    version: 1,
    phases: [
      {
        id: 'presentations-all',
        path: 'presentaciones',
        kind: 'presentation',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
      {
        id: 'supply',
        path: 'psuministro',
        kind: 'supply',
        nextPage: 1,
        done: false,
        expected: null,
        fetched: 0,
      },
    ],
    notesCursor: null,
    notesDone: true,
    detailCursor: null,
    detailDone: true,
  };
}

async function resolveLinkedSupplyErrors(): Promise<number> {
  const raw = await psql(`with linked as (
      update public.ff_catalog_import_errors e
      set resolved_at = now()
      where e.message = 'supply_without_presentation'
        and e.resolved_at is null
        and exists (
          select 1 from public.ff_catalog_identifiers i
          where i.scheme = 'cn' and i.value = e.external_key
        )
      returning 1
    )
    select count(*)::text from linked;`);
  return Number(raw);
}

async function runPresentationCensus(client: CimaClient, resumeExisting: boolean): Promise<void> {
  let run: RunRow;
  if (resumeExisting) {
    const open = await findOpenRun();
    if (!open || open.stats.mode !== 'census') throw new Error('nothing_to_resume');
    await markStatus(open.id, 'running');
    run = await loadRun(open.id);
    log(`CIMA census resume run=${run.id} page=${run.checkpoint.phases.find((phase) => !phase.done)?.nextPage ?? 'done'}`);
  } else {
    await ensureCnBaseline();
    const before = await identityHash();
    const id = await createRun('census', presentationCensusCheckpoint());
    await psql(`update public.ff_catalog_import_runs
      set stats = stats || convert_from(decode('${b64({ identityHashBefore: before, referenceCensus: 42096 })}', 'base64'), 'utf8')::jsonb
      where id = '${id}'::uuid;`);
    run = await loadRun(id);
    const probe = await client.get('presentaciones?pagina=1');
    if (probe.status !== 200) throw new Error('census_first_page_missing');
    const first = parseList(probe.body);
    if (first.pagina !== 1 || first.tamanioPagina < 1 || first.resultados.length < 1) {
      throw new Error('census_first_page_invalid');
    }
    log(`CIMA census probe total=${first.totalFilas} page=${first.pagina} size=${first.tamanioPagina} rows=${first.resultados.length} reference=42096 hash=${before}`);
  }
  let checkpoint = await importLists(run.id, run.checkpoint, client);
  const current = await loadRun(run.id);
  if (current.status === 'interrupted') return;
  assertPagination(checkpoint);
  const resolved = await resolveLinkedSupplyErrors();
  const drift = await baselineDrift();
  if (drift.changed !== 0 || drift.missing !== 0) {
    throw new Error(`census_uuid_changed:${drift.changed}:${drift.missing}`);
  }
  const hash = await identityHash();
  await psql(`update public.ff_catalog_import_runs
    set stats = stats || convert_from(decode('${b64({ identityHashAfter: hash, supplyResolved: resolved, baseline: drift.baseline })}', 'base64'), 'utf8')::jsonb,
        checkpoint = convert_from(decode('${b64(checkpoint)}', 'base64'), 'utf8')::jsonb
    where id = '${run.id}'::uuid;`);
  await markStatus(run.id, 'completed');
  await psql('drop table if exists public.ff_catalog_a24_cn_baseline;');
  log(`CIMA census completed run=${run.id} hash=${hash} baseline=${drift.baseline} supplyResolved=${resolved}`);
  await census();
  await replayStored();
}

async function runFull(client: CimaClient, resumeExisting: boolean): Promise<void> {
  let run: RunRow;
  if (resumeExisting) {
    const open = await findOpenRun();
    if (!open) throw new Error('nothing_to_resume');
    if (open.stats.mode === 'drill') {
      await runDrill(client, true);
      return;
    }
    await markStatus(open.id, 'running');
    run = await loadRun(open.id);
  } else {
    const before = await identityHash();
    const id = await createRun('full', initialCheckpoint());
    await psql(`update public.ff_catalog_import_runs
      set stats = stats || convert_from(decode('${b64({ identityHashBefore: before })}', 'base64'), 'utf8')::jsonb
      where id = '${id}'::uuid;`);
    run = await loadRun(id);
    log(`CIMA full start run=${run.id} hash=${before}`);
  }
  await repairAncientDates(run.id, run.checkpoint, client);
  run = await loadRun(run.id);
  let checkpoint = await importLists(run.id, run.checkpoint, client);
  const current = await loadRun(run.id);
  if (current.status === 'interrupted') return;
  assertPagination(checkpoint);
  checkpoint = await importNotes(run.id, checkpoint, client);
  checkpoint = await importDetails(run.id, checkpoint, client);
  const hash = await identityHash();
  await psql(`update public.ff_catalog_import_runs
    set stats = stats || convert_from(decode('${b64({ identityHashAfter: hash })}', 'base64'), 'utf8')::jsonb,
        checkpoint = convert_from(decode('${b64(checkpoint)}', 'base64'), 'utf8')::jsonb
    where id = '${run.id}'::uuid;`);
  await markStatus(run.id, 'completed');
  log(`CIMA full completed run=${run.id} hash=${hash}`);
  await census();
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (!command || !['sample', 'drill', 'full', 'resume', 'report', 'replay', 'live-sample', 'census'].includes(command)) {
    throw new Error('usage:sample|drill|full|resume|report|replay|live-sample|census');
  }
  await prepare(command);
  if (command === 'report') {
    await census();
    return;
  }
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const client = new CimaClient({ signal: controller.signal, minIntervalMs: 150, timeoutMs: 45_000, maxAttempts: 4 });
  try {
    if (command === 'sample') await runSample(client);
    else if (command === 'drill') await runDrill(client, false);
    else if (command === 'full') await runFull(client, false);
    else if (command === 'replay') await replayStored();
    else if (command === 'live-sample') await liveSample(client);
    else if (command === 'census') await runPresentationCensus(client, false);
    else {
      const open = await findOpenRun();
      if (open?.stats.mode === 'census') await runPresentationCensus(client, true);
      else await runFull(client, true);
    }
  } catch (error) {
    const open = await findOpenRun().catch(() => null);
    const code = error instanceof Error ? error.message.split(':')[0] : 'failed';
    if (open && (code === 'aborted' || code.endsWith('interrupted') || controller.signal.aborted)) {
      await markStatus(open.id, 'interrupted', code);
    } else if (open) {
      await markStatus(open.id, 'failed', code);
    }
    throw error;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'cima_import_failed';
  log(`CIMA failed ${message}`);
  process.exit(1);
});
