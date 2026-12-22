import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { syncBoard, alertsFromDiff, canRetry, canStart, dedupKey, madridToday, planIncremental, type AlertKind, type CatalogFact } from '../lib/catalog/sync-policy.ts';
import { buildPagePath } from '../lib/cima/checkpoint.ts';
import { cimaDate, needsMonograph, parseChangeFeed, readChange, type CimaChange } from '../lib/cima/changes.ts';
import { CimaClient, cimaPaths, createLimiter, parseList } from '../lib/cima/client.ts';
import { epochMsToIso, mapMedicine, mapNotes, mapPresentation, mapSupply, type CimaApplyItem } from '../lib/cima/map.ts';

const CONTAINER = 'ff-cima-catalog-a1';
const DATABASE = 'farmafacil_cima_a1';
const HOST_PORT = '127.0.0.1:54540';
const WORKTREE = 'FarmaFacil-App-catalogo-maestro-cima';
const LOG = '/tmp/cima-a3-sync.log';

type Checkpoint = {
  queryDate: string;
  nextPage: number;
  expected: number | null;
  fetched: number;
};

type Schedule = {
  overlap_days: number;
  max_days: number;
  max_attempts: number;
};

function log(message: string): void {
  const line = `${new Date().toISOString()} ${message}`;
  console.log(line);
  try {
    appendFileSync(LOG, `${line}\n`);
  } catch {
    // La salida del proceso conserva el progreso.
  }
}

function b64(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

function sqlJson(value: unknown): string {
  return `convert_from(decode('${b64(value)}', 'base64'), 'utf8')::jsonb`;
}

function assertUuid(value: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error('invalid_run_id');
  }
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
  if (result.code !== 0) throw new Error((result.stderr || result.stdout || 'psql_failed').trim());
  return result.stdout.trim();
}

async function assertIsolated(): Promise<void> {
  if (!process.cwd().endsWith(WORKTREE)) throw new Error('wrong_worktree');
  const port = await runProcess('docker', ['port', CONTAINER, '5432']);
  if (port.code !== 0 || !port.stdout.includes(HOST_PORT)) throw new Error('isolated_port_mismatch');
  const db = await psql('select current_database();');
  if (db !== DATABASE) throw new Error(`isolated_database_mismatch:${db}`);
  const shared = await psql("select (current_database() ~* '(dazfdcjscnpfvhcyjddt|gsnohwsvjxpjfcsstnfd)')::text;");
  if (shared === 't' || shared === 'true') throw new Error('isolated_database_is_shared');
}

async function applyMigrations(): Promise<void> {
  for (const name of ['108_catalog_cima_import_v1.sql', '109_catalog_cima_error_resolution_v1.sql', '110_catalog_sync_v1.sql']) {
    const sql = readFileSync(fileURLToPath(new URL(`../supabase/migrations/${name}`, import.meta.url)), 'utf8');
    await psql(sql);
  }
}

function documentsKnown(raw: Record<string, unknown>): boolean {
  if (!Array.isArray(raw.docs)) return false;
  if (raw.docs.length === 0) return true;
  return raw.docs.some((entry) => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry));
}

function factFromItem(item: CimaApplyItem, raw: Record<string, unknown>): CatalogFact {
  return {
    present: true,
    authorizationStatus: item.authorizationStatus,
    commercializationStatus: item.commercializationStatus,
    regulatoryClass: item.regulatoryClass,
    leafletUrl: item.leafletUrl,
    technicalSheetUrl: item.technicalSheetUrl,
    photoUrls: item.photos.map((photo) => photo.url),
    documentsKnown: documentsKnown(raw),
    photosKnown: Array.isArray(raw.fotos),
  };
}

function alertHash(kind: string, entity: string, signature: string): string {
  return createHash('sha256').update(`${kind}|${entity}|${signature}`).digest('hex');
}

async function scheduleOf(kind: string): Promise<Schedule> {
  const raw = await psql(
    `select coalesce(json_build_object(
      'overlap_days', overlap_days,
      'max_days', max_days,
      'max_attempts', max_attempts
    )::text, '') from public.ff_catalog_sync_schedules
    where source_code = 'cima' and job_kind = '${kind}';`,
  );
  if (!raw) return { overlap_days: kind === 'incremental' ? 1 : 0, max_days: 3, max_attempts: 4 };
  return JSON.parse(raw) as Schedule;
}

async function openRun(kind: string): Promise<{ id: string; status: string; checkpoint: Checkpoint; import_run_id: string | null } | null> {
  const raw = await psql(
    `select coalesce(json_build_object(
      'id', id, 'status', status, 'checkpoint', checkpoint, 'import_run_id', import_run_id
    )::text, '') from public.ff_catalog_sync_runs
    where source_code = 'cima' and job_kind = '${kind}' and status = any (array['running','interrupted'])
    order by started_at desc limit 1;`,
  );
  return raw ? (JSON.parse(raw) as { id: string; status: string; checkpoint: Checkpoint; import_run_id: string | null }) : null;
}

async function createSyncRun(kind: string, checkpoint: Checkpoint, attempt: number): Promise<{ id: string; importRunId: string }> {
  const raw = await psql(`
    with imported as (
      insert into public.ff_catalog_import_runs (status, checkpoint, stats)
      values ('running', '{}'::jsonb, '{"mode":"sync-${kind}"}'::jsonb)
      returning id
    ),
    synced as (
      insert into public.ff_catalog_sync_runs (source_code, job_kind, status, query_date, checkpoint, attempt, import_run_id)
      select 'cima', '${kind}', 'running', ${checkpoint.queryDate ? `'${checkpoint.queryDate}'` : 'null'}, ${sqlJson(checkpoint)}, ${attempt}, imported.id
      from imported
      returning id, import_run_id
    )
    select json_build_object('id', id, 'importRunId', import_run_id)::text from synced;
  `);
  return JSON.parse(raw) as { id: string; importRunId: string };
}

async function saveCheckpoint(runId: string, importRunId: string, checkpoint: Checkpoint, stats: Record<string, number>): Promise<void> {
  assertUuid(runId);
  assertUuid(importRunId);
  await psql(`
    update public.ff_catalog_sync_runs
    set checkpoint = ${sqlJson(checkpoint)},
        stats = coalesce(stats, '{}'::jsonb) || ${sqlJson(stats)}
    where id = '${runId}'::uuid;
    update public.ff_catalog_import_runs
    set checkpoint = ${sqlJson(checkpoint)}
    where id = '${importRunId}'::uuid;
  `);
}

async function finishPage(importRunId: string, items: CimaApplyItem[]): Promise<Record<string, number>> {
  assertUuid(importRunId);
  if (items.length === 0) return {};
  const raw = await psql(
    `select public.ff_catalog_cima_finish_page('${importRunId}'::uuid, ${sqlJson(items)}, '[]'::jsonb, '{}'::jsonb, 'sync')::text;`,
  );
  return JSON.parse(raw) as Record<string, number>;
}

async function recordAlerts(runId: string, alerts: Array<{ kind: AlertKind; entity: string; summary: string; hash: string }>): Promise<number> {
  if (alerts.length === 0) return 0;
  assertUuid(runId);
  const raw = await psql(`select public.ff_catalog_sync_record_alerts('${runId}'::uuid, ${sqlJson(alerts)})::text;`);
  return Number(raw);
}

async function loadFacts(nregistros: string[], cns: string[]): Promise<{ medicines: Record<string, CatalogFact>; presentations: Record<string, CatalogFact> }> {
  const raw = await psql(`
    select json_build_object(
      'medicines', coalesce((
        select jsonb_object_agg(m.nregistro, jsonb_build_object(
          'present', true,
          'authorizationStatus', m.authorization_status,
          'commercializationStatus', m.commercialization_status,
          'regulatoryClass', case when m.receta is true then 'PRESCRIPTION' when m.receta is false then 'OTC' else 'UNKNOWN' end,
          'leafletUrl', m.leaflet_url,
          'technicalSheetUrl', m.technical_sheet_url,
          'photoUrls', coalesce((select jsonb_agg(remote_url order by remote_url) from public.ff_catalog_media where medicine_id = m.id and commercial_ref_id is null), '[]'::jsonb),
          'documentsKnown', true,
          'photosKnown', exists (select 1 from public.ff_catalog_media where medicine_id = m.id and commercial_ref_id is null)
        ))
        from public.ff_catalog_medicines m
        where m.nregistro in (select jsonb_array_elements_text(${sqlJson(nregistros)}))
      ), '{}'::jsonb),
      'presentations', coalesce((
        select jsonb_object_agg(i.value, jsonb_build_object(
          'present', true,
          'authorizationStatus', r.authorization_status,
          'commercializationStatus', r.commercialization_status,
          'regulatoryClass', r.regulatory_class,
          'leafletUrl', null,
          'technicalSheetUrl', null,
          'photoUrls', coalesce((select jsonb_agg(remote_url order by remote_url) from public.ff_catalog_media where commercial_ref_id = r.id), '[]'::jsonb),
          'documentsKnown', false,
          'photosKnown', exists (select 1 from public.ff_catalog_media where commercial_ref_id = r.id)
        ))
        from public.ff_catalog_identifiers i
        join public.ff_catalog_commercial_refs r on r.id = i.commercial_ref_id
        where i.scheme = 'cn' and i.value in (select jsonb_array_elements_text(${sqlJson(cns)}))
      ), '{}'::jsonb)
    )::text;
  `);
  return JSON.parse(raw) as { medicines: Record<string, CatalogFact>; presentations: Record<string, CatalogFact> };
}

function feedAlerts(change: CimaChange, entity: string, signature: string): Array<{ kind: AlertKind; entity: string; summary: string; hash: string }> {
  const kinds: AlertKind[] = [];
  if (change.cambios.includes('prosp')) kinds.push('leaflet_changed');
  if (change.cambios.includes('ft')) kinds.push('technical_sheet_changed');
  if (change.cambios.includes('fotos')) kinds.push('photo_changed');
  if (change.cambios.includes('matinf')) kinds.push('safety_material');
  if (change.cambios.includes('notasSeguridad')) kinds.push('safety_note');
  return kinds.map((kind) => ({
    kind,
    entity,
    summary: `${change.nregistro} ${change.cambios.join(',') || change.tipoCambio}`,
    hash: alertHash(kind, entity, signature),
  }));
}

async function acceptEvents(runId: string, changes: CimaChange[]): Promise<void> {
  const events = changes.map((change) => ({
    externalKey: change.nregistro,
    changeType: String(change.tipoCambio),
    observedAt: epochMsToIso(change.fechaMs),
    signature: dedupKey({
      externalKey: change.nregistro,
      changeType: String(change.tipoCambio),
      observedAt: change.fechaMs == null ? null : String(change.fechaMs),
      changes: change.cambios,
    }),
  }));
  await psql(`select public.ff_catalog_sync_accept_events('${runId}'::uuid, ${sqlJson(events)})::text;`);
}

async function runIncremental(client: CimaClient, resume: boolean): Promise<void> {
  const kind = 'incremental';
  const existing = await openRun(kind);
  const decision = canStart(existing?.status ?? null, resume);
  if (decision === 'blocked') throw new Error('sync_busy');
  const rules = await scheduleOf(kind);
  let runId: string;
  let importRunId: string;
  let checkpoint: Checkpoint;
  if (decision === 'resume' && existing) {
    runId = existing.id;
    if (!existing.import_run_id) throw new Error('resume_without_import_run');
    importRunId = existing.import_run_id;
    checkpoint = existing.checkpoint;
    await psql(`
      update public.ff_catalog_sync_runs set status = 'running' where id = '${runId}'::uuid;
      update public.ff_catalog_import_runs set status = 'running' where id = '${importRunId}'::uuid;
    `);
    log(`CIMA sync resume run=${runId} page=${checkpoint.nextPage}`);
  } else {
    const syncedThrough = await psql(
      "select coalesce(synced_through::text, '') from public.ff_catalog_sync_state where source_code = 'cima' and job_kind = 'incremental';",
    );
    const today = madridToday(new Date());
    const plan = planIncremental({
      syncedThrough: syncedThrough || null,
      today,
      overlapDays: rules.overlap_days,
      maxDays: rules.max_days,
    });
    if ('error' in plan) throw new Error(plan.error);
    if (!canRetry(0, rules.max_attempts)) throw new Error('retries_exhausted');
    checkpoint = { queryDate: plan.queryDate, nextPage: 1, expected: null, fetched: 0 };
    const created = await createSyncRun(kind, checkpoint, 1);
    runId = created.id;
    importRunId = created.importRunId;
    log(`CIMA sync start run=${runId} date=${cimaDate(plan.queryDate)} overlap=${rules.overlap_days}`);
  }
  const limit = createLimiter(2);
  let consecutive = 0;
  const totals = { events: 0, monographs: 0, skipped: 0, alerts: 0 };
  while (true) {
    const path = buildPagePath(cimaPaths.changes(cimaDate(checkpoint.queryDate)), checkpoint.nextPage);
    const response = await client.get(path);
    if (response.status === 204) break;
    const list = parseChangeFeed(response.body);
    if (checkpoint.expected == null) checkpoint.expected = list.totalFilas;
    else if (checkpoint.expected !== list.totalFilas) throw new Error('total_changed_mid_phase');
    const changes = list.resultados.map(readChange).filter((change): change is CimaChange => change != null);
    const signatures = changes.map((change) =>
      dedupKey({
        externalKey: change.nregistro,
        changeType: String(change.tipoCambio),
        observedAt: change.fechaMs == null ? null : String(change.fechaMs),
        changes: change.cambios,
      }),
    );
    const knownRaw = await psql(
      `select coalesce(jsonb_agg(signature), '[]'::jsonb)::text from public.ff_catalog_sync_events where signature in (select jsonb_array_elements_text(${sqlJson(signatures)}));`,
    );
    const known = new Set<string>(JSON.parse(knownRaw) as string[]);
    const pending = changes.filter((_, index) => !known.has(signatures[index]));
    totals.events += changes.length;
    const detailed = pending.filter((change) => needsMonograph(change) || change.tipoCambio === 2);
    totals.skipped += pending.length - detailed.length;
    const items: CimaApplyItem[] = [];
    const alerts: Array<{ kind: AlertKind; entity: string; summary: string; hash: string }> = [];
    for (const change of pending) {
      const signature = dedupKey({
        externalKey: change.nregistro,
        changeType: String(change.tipoCambio),
        observedAt: change.fechaMs == null ? null : String(change.fechaMs),
        changes: change.cambios,
      });
      alerts.push(...feedAlerts(change, `nreg:${change.nregistro}`, signature));
    }
    const bodies = new Map<string, Record<string, unknown>>();
    await Promise.all(
      detailed.map((change) =>
        limit(async () => {
          try {
            const monograph = await client.get(cimaPaths.medicine(change.nregistro));
            consecutive = 0;
            if (monograph.status === 204) {
              if (change.tipoCambio === 2 && /^[A-Za-z0-9-]{1,32}$/.test(change.nregistro)) {
                alerts.push({
                  kind: 'registry_withdrawal',
                  entity: `nreg:${change.nregistro}`,
                  summary: change.nombre ?? change.nregistro,
                  hash: alertHash('registry_withdrawal', change.nregistro, String(change.fechaMs ?? '')),
                });
                await psql(
                  `select public.ff_catalog_sync_observe('${runId}'::uuid, (${sqlJson(`nreg:${change.nregistro}`)}) #>> '{}', 'withdrawn');`,
                );
              }
              return;
            }
            if (monograph.body && typeof monograph.body === 'object' && !Array.isArray(monograph.body)) {
              bodies.set(change.nregistro, monograph.body as Record<string, unknown>);
            }
          } catch (error) {
            consecutive += 1;
            if (consecutive >= 8) throw error;
          }
        }),
      ),
    );
    totals.monographs += bodies.size;
    const presentationCns = [...bodies.values()].flatMap((body) =>
      Array.isArray(body.presentaciones)
        ? body.presentaciones.flatMap((row) => (row && typeof row === 'object' && typeof (row as { cn?: unknown }).cn === 'string' ? [(row as { cn: string }).cn] : []))
        : [],
    );
    const facts = await loadFacts([...bodies.keys()], presentationCns);
    for (const [nregistro, body] of bodies) {
      const mapped = mapMedicine(body);
      if (!mapped.ok) continue;
      const before = facts.medicines[nregistro] ?? null;
      const after = factFromItem(mapped.item, body);
      const signature = nregistro;
      for (const kind of alertsFromDiff('medicine', before, after, { contradiction: Boolean(mapped.item.contradiction) })) {
        alerts.push({ kind, entity: `nreg:${nregistro}`, summary: mapped.item.medicineName ?? nregistro, hash: alertHash(kind, nregistro, signature + mapped.item.contentHash) });
      }
      items.push(mapped.item);
      const presentations = Array.isArray(body.presentaciones) ? body.presentaciones : [];
      for (const row of presentations) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
        const presentation = mapPresentation(row, mapped.item.receta);
        if (!presentation.ok || !presentation.item.cn) continue;
        const previous = facts.presentations[presentation.item.cn] ?? null;
        const next = factFromItem(presentation.item, row as Record<string, unknown>);
        for (const kind of alertsFromDiff('presentation', previous, next, { contradiction: Boolean(presentation.item.contradiction) })) {
          alerts.push({
            kind,
            entity: `cn:${presentation.item.cn}`,
            summary: presentation.item.presentationName ?? presentation.item.cn,
            hash: alertHash(kind, presentation.item.cn, presentation.item.contentHash),
          });
        }
        items.push(presentation.item);
      }
      if (changes.find((change) => change.nregistro === nregistro)?.cambios.includes('notasSeguridad')) {
        const notes = await client.get(cimaPaths.notes(nregistro));
        if (notes.status === 200 && Array.isArray(notes.body)) {
          for (const note of mapNotes(nregistro, notes.body)) {
            if (note.ok) items.push(note.item);
          }
        }
      }
    }
    for (let offset = 0; offset < items.length; offset += 100) {
      await finishPage(importRunId, items.slice(offset, offset + 100));
    }
    await acceptEvents(runId, pending);
    totals.alerts += await recordAlerts(runId, alerts);
    checkpoint.fetched += list.resultados.length;
    checkpoint.nextPage += 1;
    await saveCheckpoint(runId, importRunId, checkpoint, totals);
    const percent = checkpoint.expected ? ((checkpoint.fetched / checkpoint.expected) * 100).toFixed(1) : '0.0';
    log(`CIMA sync page=${checkpoint.nextPage - 1} fetched=${checkpoint.fetched} expected=${checkpoint.expected} percent=${percent} monographs=${totals.monographs} alerts=${totals.alerts}`);
    if (list.resultados.length < list.tamanioPagina) {
      if (checkpoint.expected != null && checkpoint.fetched !== checkpoint.expected) throw new Error('pagination_mismatch');
      break;
    }
  }
  await psql(`
    insert into public.ff_catalog_sync_state (source_code, job_kind, synced_through, last_success_at, last_attempt_at, last_error)
    values ('cima', 'incremental', '${checkpoint.queryDate}'::date, now(), now(), null)
    on conflict (source_code, job_kind) do update
    set synced_through = excluded.synced_through,
        last_success_at = excluded.last_success_at,
        last_attempt_at = excluded.last_attempt_at,
        last_error = null;
    update public.ff_catalog_sync_runs set status = 'completed', finished_at = now(), stats = coalesce(stats, '{}'::jsonb) || ${sqlJson(totals)} where id = '${runId}'::uuid;
    update public.ff_catalog_import_runs set status = 'completed', finished_at = now() where id = '${importRunId}'::uuid;
  `);
  log(`CIMA sync completed run=${runId} events=${totals.events} monographs=${totals.monographs} skipped=${totals.skipped} alerts=${totals.alerts}`);
}

async function collectSupply(client: CimaClient, attempts: number): Promise<{ rows: Record<string, unknown>[]; consistent: boolean; observations: number[] }> {
  let union = new Map<string, Record<string, unknown>>();
  const observations: number[] = [];
  for (let pass = 1; pass <= attempts; pass += 1) {
    const seen = new Map<string, Record<string, unknown>>();
    const totals: number[] = [];
    let page = 1;
    let declared: number | null = null;
    let covered = 0;
    let short = false;
    while (page <= 15) {
      const response = await client.get(buildPagePath(cimaPaths.supply(), page));
      if (response.status === 204) {
        short = true;
        break;
      }
      const list = parseList(response.body);
      totals.push(list.totalFilas);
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
    observations.push(...totals);
    union = new Map([...union, ...seen]);
    const stable = declared != null && totals.every((total) => total === declared) && short && covered === declared;
    log(`CIMA supply pass=${pass} rows=${covered} declared=${declared ?? 'null'} stable=${stable}`);
    if (stable) return { rows: [...seen.values()], consistent: true, observations };
  }
  return { rows: [...union.values()], consistent: false, observations };
}

async function runSupply(client: CimaClient): Promise<void> {
  const rules = await scheduleOf('supply');
  if (await openRun('supply')) throw new Error('sync_busy');
  const checkpoint: Checkpoint = { queryDate: madridToday(new Date()), nextPage: 1, expected: null, fetched: 0 };
  const created = await createSyncRun('supply', checkpoint, 1);
  const snapshot = await collectSupply(client, Math.min(rules.max_attempts, 3));
  const knownRaw = await psql("select coalesce(jsonb_agg(value), '[]'::jsonb)::text from public.ff_catalog_identifiers where scheme = 'cn';");
  const known = new Set<string>(JSON.parse(knownRaw) as string[]);
  const items: CimaApplyItem[] = [];
  const seen: string[] = [];
  for (const row of snapshot.rows) {
    const mapped = mapSupply(row);
    if (!mapped.ok || !mapped.item.cn) continue;
    seen.push(mapped.item.cn);
    if (!known.has(mapped.item.cn)) {
      await psql(
        `select public.ff_catalog_sync_record_incident('supply_without_presentation', '${mapped.item.cn}', ${sqlJson(row)}, '${mapped.item.contentHash}');`,
      );
      continue;
    }
    items.push(mapped.item);
  }
  for (let offset = 0; offset < items.length; offset += 100) {
    await finishPage(created.importRunId, items.slice(offset, offset + 100));
  }
  let closed = { closed: 0, held: true };
  if (snapshot.consistent) {
    await psql(`
      with ranked as (
        select id, row_number() over (partition by commercial_ref_id order by observed_at desc, id desc) as rn
        from public.ff_catalog_supply_issues
        where active
      )
      update public.ff_catalog_supply_issues issue
      set active = false
      from ranked
      where issue.id = ranked.id and ranked.rn > 1;
    `);
    const raw = await psql(
      `select public.ff_catalog_supply_reconcile(array(select jsonb_array_elements_text(${sqlJson(seen)})), true)::text;`,
    );
    closed = JSON.parse(raw) as { closed: number; held: boolean };
  }
  const status = snapshot.consistent ? 'completed' : 'failed';
  const error = snapshot.consistent ? null : 'supply_total_unstable';
  await psql(`
    insert into public.ff_catalog_sync_state (source_code, job_kind, synced_through, last_success_at, last_attempt_at, last_error)
    values ('cima', 'supply', null, ${snapshot.consistent ? 'now()' : 'null'}, now(), ${error ? `'${error}'` : 'null'})
    on conflict (source_code, job_kind) do update
    set last_attempt_at = excluded.last_attempt_at,
        last_success_at = coalesce(excluded.last_success_at, public.ff_catalog_sync_state.last_success_at),
        last_error = excluded.last_error;
    update public.ff_catalog_sync_runs
    set status = '${status}', finished_at = now(), last_error = ${error ? `'${error}'` : 'null'},
        stats = ${sqlJson({ seen: seen.length, consistent: snapshot.consistent, closed: closed.closed, held: closed.held })}
    where id = '${created.id}'::uuid;
    update public.ff_catalog_import_runs set status = '${status}', finished_at = now() where id = '${created.importRunId}'::uuid;
  `);
  log(`CIMA supply ${status} seen=${seen.length} closed=${closed.closed} held=${closed.held} observations=${snapshot.observations.join(',')}`);
  if (!snapshot.consistent) throw new Error('supply_total_unstable');
}

async function runReconcile(client: CimaClient, pageLimit: number | null): Promise<void> {
  if (await openRun('reconcile')) throw new Error('sync_busy');
  const checkpoint: Checkpoint = { queryDate: madridToday(new Date()), nextPage: 1, expected: null, fetched: 0 };
  const created = await createSyncRun('reconcile', checkpoint, 1);
  let page = 1;
  let expected: number | null = null;
  let fetched = 0;
  while (pageLimit == null || page <= pageLimit) {
    const response = await client.get(buildPagePath(cimaPaths.presentations(), page));
    if (response.status === 204) break;
    const list = parseList(response.body);
    if (expected == null) expected = list.totalFilas;
    else if (expected !== list.totalFilas) throw new Error('total_changed_mid_phase');
    const cns = list.resultados.flatMap((row) => (typeof row.cn === 'string' ? [row.cn] : []));
    await psql(`
      insert into public.ff_catalog_sync_seen (run_id, entity_key)
      select '${created.id}'::uuid, value
      from jsonb_array_elements_text(${sqlJson(cns)}) value
      on conflict do nothing;
    `);
    const recetaRaw = await psql("select coalesce(jsonb_object_agg(nregistro, receta), '{}'::jsonb)::text from public.ff_catalog_medicines;");
    const receta = JSON.parse(recetaRaw) as Record<string, boolean | null>;
    const items: CimaApplyItem[] = [];
    for (const row of list.resultados) {
      const nregistro = typeof row.nregistro === 'string' ? row.nregistro : null;
      const mapped = mapPresentation(row, nregistro ? (receta[nregistro] ?? null) : null);
      if (mapped.ok) items.push(mapped.item);
    }
    for (let offset = 0; offset < items.length; offset += 100) {
      await finishPage(created.importRunId, items.slice(offset, offset + 100));
    }
    fetched += list.resultados.length;
    log(`CIMA reconcile page=${page} fetched=${fetched} expected=${expected}`);
    const complete = list.resultados.length < list.tamanioPagina;
    page += 1;
    if (complete) {
      if (expected != null && fetched !== expected) throw new Error('pagination_mismatch');
      break;
    }
    if (pageLimit != null && page > pageLimit) break;
  }
  const complete = pageLimit == null && expected != null && fetched === expected;
  if (complete) {
    await psql(`
      insert into public.ff_catalog_registry_observations (source_id, run_id, entity_key, observation)
      select source.id, '${created.id}'::uuid, identifier.value, 'absent_pending'
      from public.ff_catalog_identifiers identifier
      join public.ff_catalog_sources source on source.code = 'cima'
      where identifier.scheme = 'cn'
        and not exists (
          select 1 from public.ff_catalog_sync_seen seen
          where seen.run_id = '${created.id}'::uuid and seen.entity_key = identifier.value
        );
    `);
  }
  await psql(`
    update public.ff_catalog_sync_runs
    set status = 'completed', finished_at = now(),
        stats = ${sqlJson({ fetched, expected, absenceMarked: complete })}
    where id = '${created.id}'::uuid;
    update public.ff_catalog_import_runs set status = 'completed', finished_at = now() where id = '${created.importRunId}'::uuid;
    insert into public.ff_catalog_sync_state (source_code, job_kind, synced_through, last_success_at, last_attempt_at)
    values ('cima', 'reconcile', current_date, now(), now())
    on conflict (source_code, job_kind) do update
    set synced_through = excluded.synced_through, last_success_at = now(), last_attempt_at = now(), last_error = null;
  `);
  log(`CIMA reconcile completed fetched=${fetched} expected=${expected} absenceMarked=${complete}`);
}

async function showStatus(): Promise<void> {
  const raw = await psql('select public.ff_catalog_sync_status()::text;');
  const status = JSON.parse(raw) as { schedules: Array<{ source_code: string; job_kind: 'incremental' | 'supply' | 'reconcile'; timezone: string; local_times: string[]; weekdays: number[] | null; enabled: boolean }> };
  const board = syncBoard(new Date(), status.schedules ?? []);
  log(`CIMA status ${JSON.stringify({ ...status, next: board })}`);
}

async function runSynthetic(): Promise<void> {
  const sample = await psql(
    "select value || '|' || commercial_ref_id::text || '|' || coalesce((select nregistro from public.ff_catalog_medicines m join public.ff_catalog_commercial_refs r on r.id = i.commercial_ref_id and r.medicine_id = m.id), '') from public.ff_catalog_identifiers i where scheme = 'cn' order by value limit 1;",
  );
  const [cn, refId, nregistro] = sample.split('|');
  if (!/^[0-9]{6,7}$/.test(cn) || !/^[0-9a-f-]{36}$/i.test(refId)) throw new Error('synthetic_sample_invalid');
  const created = mapMedicine({ nregistro: 'A3SYN1', nombre: 'SINTETICO A3', receta: false, comerc: true, estado: { aut: 1_700_000_000_000 }, pactivos: 'PARACETAMOL', labtitular: 'LAB A3' });
  const renamed = mapMedicine({ nregistro: 'A3SYN1', nombre: 'SINTETICO A3 REVISADO', receta: false, comerc: true, estado: { aut: 1_700_000_000_000 }, pactivos: 'PARACETAMOL', labtitular: 'LAB A3' });
  const suspended = mapMedicine({ nregistro: 'A3SYN1', nombre: 'SINTETICO A3 REVISADO', receta: false, comerc: true, estado: { aut: 1_700_000_000_000, susp: 1_710_000_000_000 }, pactivos: 'PARACETAMOL', labtitular: 'LAB A3' });
  const revoked = mapMedicine({ nregistro: 'A3SYN1', nombre: 'SINTETICO A3 REVISADO', receta: true, comerc: false, estado: { rev: 1_720_000_000_000 }, pactivos: 'PARACETAMOL', labtitular: 'LAB A3' });
  const presentation = mapPresentation({ cn: '9900017', nregistro: 'A3SYN1', nombre: 'SINTETICO A3 20 COMPRIMIDOS', receta: false, comerc: true, estado: { aut: 1_700_000_000_000 } }, false);
  const supply = mapSupply({ cn: '9900017', activo: true, observ: 'Prueba de suministro', fini: 1_700_000_000_000 });
  const existing = mapPresentation({ cn, nregistro: nregistro || '42956', nombre: 'NOMBRE SINTETICO QUE NO SE CONSERVA', receta: true, comerc: true, estado: { aut: 1_700_000_000_000 } }, true);
  for (const item of [created, renamed, suspended, revoked, presentation, supply, existing]) {
    if (!item.ok) throw new Error(`synthetic_map:${item.reason}`);
  }
  if (!created.ok || !renamed.ok || !suspended.ok || !revoked.ok || !presentation.ok || !supply.ok || !existing.ok) return;
  const sql = `
begin;
do $synthetic$
declare
  v_run uuid;
  v_action text;
  v_ref uuid;
  v_payloads integer;
  v_closed jsonb;
  v_ffgen integer;
  v_products integer;
begin
  insert into public.ff_catalog_import_runs (status, checkpoint, stats)
  values ('running', '{}'::jsonb, '{"mode":"synthetic"}'::jsonb)
  returning id into v_run;

  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(created.item)});
  if v_action <> 'medicine_inserted' then raise exception 'FAIL alta medicamento %', v_action; end if;
  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(presentation.item)});
  if v_action not in ('ref_inserted', 'ref_inserted_conflict') then raise exception 'FAIL alta presentacion %', v_action; end if;

  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(renamed.item)});
  if v_action not like 'medicine_updated%' then raise exception 'FAIL modificacion %', v_action; end if;

  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(suspended.item)});
  if (select authorization_status from public.ff_catalog_medicines where nregistro = 'A3SYN1') <> 'suspended' then
    raise exception 'FAIL suspension %', v_action;
  end if;
  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(revoked.item)});
  if (select authorization_status from public.ff_catalog_medicines where nregistro = 'A3SYN1') <> 'revoked' then
    raise exception 'FAIL revocacion';
  end if;
  if (select commercialization_status from public.ff_catalog_medicines where nregistro = 'A3SYN1') <> 'not_commercialized' then
    raise exception 'FAIL comercializacion';
  end if;
  if (select receta from public.ff_catalog_medicines where nregistro = 'A3SYN1') is not true then
    raise exception 'FAIL receta';
  end if;

  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(supply.item)});
  if v_action <> 'supply_inserted' then raise exception 'FAIL suministro %', v_action; end if;
  v_closed := public.ff_catalog_supply_reconcile(array['9900017'], false);
  if coalesce((v_closed->>'held')::boolean, false) is not true or coalesce((v_closed->>'closed')::int, 0) <> 0 then
    raise exception 'FAIL paginacion %', v_closed;
  end if;
  if public.ff_catalog_sync_record_incident('supply_without_presentation', '9900099', '{"cn":"9900099"}'::jsonb, 'synthetic-hash-9900099') <> 'recorded' then
    raise exception 'FAIL incidencia';
  end if;
  if exists (select 1 from public.ff_catalog_identifiers where scheme = 'cn' and value = '9900099') then
    raise exception 'FAIL referencia ficticia';
  end if;

  select count(*) into v_payloads from public.ff_catalog_source_payloads where entity_key = 'nreg:A3SYN1';
  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(revoked.item)});
  if v_action <> 'medicine_unchanged' then raise exception 'FAIL idempotencia %', v_action; end if;
  if (select count(*) from public.ff_catalog_source_payloads where entity_key = 'nreg:A3SYN1') <> v_payloads then
    raise exception 'FAIL payload duplicado';
  end if;

  v_action := public.ff_catalog_cima_apply(v_run, ${sqlJson(existing.item)});
  select commercial_ref_id into v_ref from public.ff_catalog_identifiers where scheme = 'cn' and value = '${cn}';
  if v_ref::text <> '${refId}' then raise exception 'FAIL uuid %', v_ref; end if;
  if (select count(*) from public.ff_catalog_identifiers where scheme = 'cn' and value = '${cn}') <> 1 then
    raise exception 'FAIL duplicado';
  end if;

  select count(*) into v_ffgen from public.ff_master_catalog_products;
  select count(*) into v_products from public.pharmacy_products;
  if v_ffgen <> 100 or v_products <> 0 then raise exception 'FAIL catalogos % %', v_ffgen, v_products; end if;
  if exists (
    select 1 from public.ff_catalog_commercial_refs
    where publication_status <> 'internal' or legal_publication_grant
  ) then raise exception 'FAIL publicacion'; end if;
  if exists (select 1 from public.ff_catalog_commercial_refs r where public.ff_catalog_commercial_flow_allowed(r.id)) then
    raise exception 'FAIL flujo';
  end if;
  if exists (select 1 from public.ff_catalog_identifiers where scheme in ('ean', 'gtin')) then
    raise exception 'FAIL ean';
  end if;

  insert into public.ff_catalog_sync_runs (source_code, job_kind, status) values ('synthetic', 'incremental', 'running');
  begin
    insert into public.ff_catalog_sync_runs (source_code, job_kind, status) values ('synthetic', 'incremental', 'running');
    raise exception 'FAIL simultanea';
  exception
    when unique_violation then null;
  end;
  if (select max_attempts from public.ff_catalog_sync_schedules where source_code = 'cima' and job_kind = 'incremental') <> 4 then
    raise exception 'FAIL reintentos';
  end if;
  if exists (select 1 from public.ff_catalog_sync_schedules where enabled) then
    raise exception 'FAIL programacion activa';
  end if;
end
$synthetic$;
rollback;
select 'SYNTHETIC_PASS';
select case when count(*) = 0 then 'NONE_LEFT' else 'LEFTOVER' end from public.ff_catalog_identifiers where value in ('9900017', '9900099');
`;
  const output = await psql(sql);
  if (!output.includes('SYNTHETIC_PASS') || !output.includes('NONE_LEFT')) {
    throw new Error(`synthetic_failed:${output}`);
  }
  log('CIMA synthetic PASS');
}

async function markInterrupted(error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message.split(':')[0] : 'failed';
  const safe = message.replace(/[^a-z0-9_]/gi, '').slice(0, 80) || 'failed';
  await psql(`
    update public.ff_catalog_sync_runs
    set status = 'interrupted', last_error = '${safe}'
    where status = 'running';
    update public.ff_catalog_import_runs
    set status = 'interrupted', last_error = '${safe}'
    where status = 'running' and coalesce(stats->>'mode', '') like 'sync-%';
  `).catch(() => undefined);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  if (!command || !['incremental', 'resume', 'supply', 'reconcile', 'reconcile-drill', 'status', 'synthetic'].includes(command)) {
    throw new Error('usage:incremental|resume|supply|reconcile|reconcile-drill|status|synthetic');
  }
  await assertIsolated();
  await applyMigrations();
  if (command === 'status') {
    await showStatus();
    return;
  }
  if (command === 'synthetic') {
    await runSynthetic();
    return;
  }
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const client = new CimaClient({ signal: controller.signal, minIntervalMs: 150, timeoutMs: 45_000, maxAttempts: 4 });
  try {
    if (command === 'incremental') await runIncremental(client, false);
    else if (command === 'resume') await runIncremental(client, true);
    else if (command === 'supply') await runSupply(client);
    else if (command === 'reconcile') await runReconcile(client, null);
    else await runReconcile(client, 1);
    await showStatus();
  } catch (error) {
    await markInterrupted(error);
    throw error;
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'failed';
  log(`CIMA sync failed ${message}`);
  process.exitCode = 1;
});
