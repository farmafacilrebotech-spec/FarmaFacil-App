import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { cimaDate, needsMonograph, parseChangeFeed, readChange } from '../cima/changes.ts';
import {
  alertsFromDiff,
  canRetry,
  canStart,
  connectorStatus,
  dedupKey,
  estimateAnnualBytes,
  statsAreConsistent,
  planIncremental,
  presenceDecision,
  supplyClosure,
  syncBoard,
  utcForLocal,
  type CatalogFact,
} from './sync-policy.ts';

const migration = readFileSync(join(process.cwd(), 'supabase/migrations/165_catalog_sync_v1.sql'), 'utf8');

const fact = (overrides: Partial<CatalogFact> = {}): CatalogFact => ({
  present: true,
  authorizationStatus: 'authorized',
  commercializationStatus: 'commercialized',
  regulatoryClass: 'OTC',
  leafletUrl: 'https://cima.aemps.es/leaflet',
  technicalSheetUrl: 'https://cima.aemps.es/ft',
  photoUrls: ['https://cima.aemps.es/cima/fotos/thumbnails/materialas/1/1_materialas.jpg'],
  documentsKnown: true,
  photosKnown: true,
  ...overrides,
});

describe('sincronización incremental', () => {
  it('no relee la historia cuando todavía no hay una fecha exitosa', () => {
    assert.deepEqual(planIncremental({ syncedThrough: null, today: '2026-11-25', overlapDays: 1, maxDays: 3 }), {
      queryDate: '2026-11-25',
    });
  });

  it('solapa el último día correcto y rechaza un hueco mayor que el máximo', () => {
    assert.deepEqual(planIncremental({ syncedThrough: '2026-11-25', today: '2026-11-26', overlapDays: 1, maxDays: 3 }), {
      queryDate: '2026-11-25',
    });
    assert.deepEqual(planIncremental({ syncedThrough: '2026-11-20', today: '2026-11-25', overlapDays: 1, maxDays: 3 }), {
      error: 'window_too_large',
    });
  });

  it('deduplica el mismo evento y deja pasar uno distinto', () => {
    const first = dedupKey({ externalKey: '42956', changeType: '3', observedAt: '1795593395000', changes: ['matinf'] });
    const same = dedupKey({ externalKey: '42956', changeType: '3', observedAt: '1795593395000', changes: ['matinf'] });
    const other = dedupKey({ externalKey: '42956', changeType: '3', observedAt: '1795593395000', changes: ['estado'] });
    assert.equal(first, same);
    assert.notEqual(first, other);
  });

  it('no pide la ficha si el único cambio es material informativo', () => {
    const matinf = readChange({ nregistro: '42956', tipoCambio: 3, cambio: ['matinf'], fecha: 1, nombre: 'A' });
    const alta = readChange({ nregistro: '1', tipoCambio: 1, cambio: [], fecha: 1, nombre: 'B' });
    const estado = readChange({ nregistro: '2', tipoCambio: 3, cambio: ['estado', 'comerc'], fecha: 1, nombre: 'C' });
    assert.equal(matinf && needsMonograph(matinf), false);
    assert.equal(alta && needsMonograph(alta), true);
    assert.equal(estado && needsMonograph(estado), true);
    const supplyOnly = readChange({ nregistro: '3', tipoCambio: 3, cambio: ['psum'], fecha: 1, nombre: 'D' });
    assert.equal(supplyOnly && needsMonograph(supplyOnly), false);
  });

  it('acepta el array cambio cuando la respuesta no trae resultados', () => {
    const parsed = parseChangeFeed({ totalFilas: 1, pagina: 1, tamanioPagina: 200, cambio: [{ nregistro: 'BE114572' }] });
    assert.equal(parsed.resultados.length, 1);
    assert.equal(cimaDate('2026-11-25'), '25/11/2026');
  });
});

describe('alertas y presencia', () => {
  it('detecta alta, suspensión, revocación, receta, comercialización, documentos y fotos', () => {
    assert.deepEqual(alertsFromDiff('medicine', null, fact()), ['medicine_created']);
    assert.ok(alertsFromDiff('presentation', null, fact()).includes('presentation_created'));
    assert.ok(alertsFromDiff('medicine', fact(), fact({ authorizationStatus: 'suspended' })).includes('suspended'));
    assert.ok(alertsFromDiff('medicine', fact(), fact({ authorizationStatus: 'revoked' })).includes('revoked'));
    assert.ok(alertsFromDiff('medicine', fact(), fact({ regulatoryClass: 'PRESCRIPTION' })).includes('prescription_changed'));
    assert.ok(
      alertsFromDiff('medicine', fact(), fact({ commercializationStatus: 'not_commercialized' })).includes(
        'commercialization_changed',
      ),
    );
    assert.ok(alertsFromDiff('medicine', fact(), fact({ leafletUrl: 'https://cima.aemps.es/nuevo' })).includes('leaflet_changed'));
    assert.ok(
      alertsFromDiff('medicine', fact(), fact({ technicalSheetUrl: 'https://cima.aemps.es/ft-2' })).includes(
        'technical_sheet_changed',
      ),
    );
    assert.ok(alertsFromDiff('medicine', fact(), fact(), { safetyNote: true }).includes('safety_note'));
    assert.ok(alertsFromDiff('medicine', fact(), fact(), { safetyMaterial: true }).includes('safety_material'));
    assert.ok(alertsFromDiff('medicine', fact(), fact({ photoUrls: [] })).includes('photo_changed'));
    assert.ok(alertsFromDiff('presentation', fact(), fact({ regulatoryClass: 'UNKNOWN' })).includes('classification_inconsistency'));
  });

  it('no cierra suministros si la paginación no es consistente y no borra una ausencia', () => {
    assert.deepEqual(supplyClosure({ consistent: false, seen: ['1'], active: ['1', '2'] }), { close: [], held: true });
    assert.deepEqual(supplyClosure({ consistent: true, seen: ['1'], active: ['1', '2'] }), { close: ['2'], held: false });
    assert.equal(presenceDecision({ paginationConsistent: false, seenInList: false, confirmedWithdrawal: false }), 'unchanged_due_to_error');
    assert.equal(presenceDecision({ paginationConsistent: true, seenInList: false, confirmedWithdrawal: false }), 'absent_pending');
    assert.equal(presenceDecision({ paginationConsistent: true, seenInList: false, confirmedWithdrawal: true }), 'withdrawn');
    assert.equal(presenceDecision({ paginationConsistent: true, seenInList: true, confirmedWithdrawal: false }), 'present');
  });
});

describe('ejecución y horario', () => {
  it('bloquea una segunda ejecución y reanuda solo una interrumpida', () => {
    assert.equal(canStart('running', false), 'blocked');
    assert.equal(canStart('running', true), 'blocked');
    assert.equal(canStart('interrupted', false), 'blocked');
    assert.equal(canStart('interrupted', true), 'resume');
    assert.equal(canStart(null, false), 'start');
  });

  it('agota los reintentos en el máximo configurado', () => {
    assert.equal(canRetry(3, 4), true);
    assert.equal(canRetry(4, 4), false);
  });

  it('calcula las 03:00 de Madrid en invierno, verano y el cambio de hora', () => {
    assert.equal(utcForLocal('2026-11-25', '03:00', 'Europe/Madrid'), '2026-11-25T02:00:00.000Z');
    assert.equal(utcForLocal('2026-07-25', '03:00', 'Europe/Madrid'), '2026-07-25T01:00:00.000Z');
    assert.equal(utcForLocal('2026-03-29', '03:00', 'Europe/Madrid'), '2026-03-29T01:00:00.000Z');
    assert.equal(utcForLocal('2026-10-25', '03:00', 'Europe/Madrid'), '2026-10-25T02:00:00.000Z');
  });

  it('calcula la próxima hora local aunque la tarea siga apagada', () => {
    const board = syncBoard(new Date('2026-11-25T12:00:00.000Z'), [
      {
        source_code: 'cima',
        job_kind: 'incremental',
        timezone: 'Europe/Madrid',
        local_times: ['03:00'],
        weekdays: null,
        enabled: false,
      },
    ]);
    assert.equal(board[0]?.enabled, false);
    assert.equal(board[0]?.nextAt, '2026-11-26T02:00:00.000Z');
  });

  it('mantiene CIMA como único conector activo', () => {
    assert.equal(connectorStatus('cima'), 'active');
    assert.equal(connectorStatus('medipim'), 'not_connected');
    assert.equal(connectorStatus('fedefarma'), 'not_connected');
    assert.equal(connectorStatus('pharmacy_software'), 'not_connected');
  });
});

describe('almacenamiento', () => {
  it('no hace crecer la base al repetir payloads idénticos', () => {
    const quiet = estimateAnnualBytes({
      substantiveChangesPerDay: 40,
      matinfEventsPerDay: 200,
      avgMedicinePayloadBytes: 1737,
      avgEventBytes: 200,
      weeklyUnchangedPayloads: 42123,
      avgPresentationPayloadBytes: 1456,
    });
    assert.equal(quiet.weeklyWithDedup, quiet.incrementalOnly);
    assert.ok(quiet.weeklyWithoutDedup > quiet.weeklyWithDedup * 10);
  });

  it('no abre el candado ni programa tareas en entornos compartidos', () => {
    assert.match(readFileSync('supabase/prepared/catalog-master/originales/110_catalog_sync_v1.sql', 'utf8'), /cima_sync_refuses_shared_database/);
    assert.match(migration, /catalog_staging_requires_explicit_authorization/);
    assert.match(migration, /catalog_staging_database_mismatch/);
    assert.match(migration, /enabled boolean not null default false/);
    assert.doesNotMatch(migration, /alter table public\.pharmacy_products/i);
    assert.doesNotMatch(migration, /alter table public\.ff_master_catalog_products/i);
    assert.doesNotMatch(migration, /ff_kiosk_create_order_v1|ff_public_catalog_list_v1/);
    assert.doesNotMatch(migration, /'published'/);
    assert.match(migration, /sync_forbidden/);
    assert.doesNotMatch(migration, /create extension if not exists pg_cron/i);
  });

  it('no cruza los payloads con el catálogo de tablas', () => {
    const stats = migration.slice(migration.indexOf('function public.ff_catalog_superadmin_stats'));
    assert.ok(stats.length > 0);
    assert.doesNotMatch(stats, /ff_catalog_source_payloads\s*,\s*pg_class/i);
    assert.doesNotMatch(stats, /from\s+public\.ff_catalog_source_payloads\s*,/i);
    assert.match(stats, /pg_total_relation_size\('public\.ff_catalog_source_payloads'\)/);
    assert.match(stats, /photosAuthorizedForPublication/);
    assert.match(stats, /technicalSheet/);
    assert.match(stats, /activeIngredients/);
    assert.match(stats, /'atc'/);
    assert.match(stats, /laboratories/);
    assert.equal(
      statsAreConsistent({
        databaseBytes: 441_000_000,
        catalogBytes: 40 * 1024 ** 4,
        payloadCount: 3_464_328,
        duplicatePayloads: 0,
        photosAuthorizedForPublication: 0,
      }),
      'catalog_larger_than_database',
    );
    assert.equal(
      statsAreConsistent({
        databaseBytes: 441_000_000,
        catalogBytes: 430_000_000,
        payloadCount: 101_892,
        duplicatePayloads: 0,
        photosAuthorizedForPublication: 0,
      }),
      null,
    );
  });
});
