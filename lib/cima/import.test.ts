import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { CimaClient, parseList } from './client.ts';
import { assessPage, initialCheckpoint, markPage, nextPhase, restartPhase } from './checkpoint.ts';
import { mapMedicine, mapPresentation, mapSupply, normalizeCn, photoBelongsToRegistration } from './map.ts';

const migration = readFileSync(
  join(process.cwd(), 'supabase/migrations/163_catalog_cima_import_v1.sql'),
  'utf8',
);

describe('paginación CIMA', () => {
  it('acepta la última página corta cuando el total cuadra', () => {
    const page = assessPage({ page: 104, pageSize: 200, rowCount: 13, totalFilas: 20613 });
    assert.equal(page.error, null);
    assert.equal(page.done, true);
  });

  it('detiene una página corta que no llega al total', () => {
    const page = assessPage({ page: 50, pageSize: 200, rowCount: 100, totalFilas: 20613 });
    assert.equal(page.error, 'short_page');
  });

  it('reinicia solo la fase cuyo total cambió', () => {
    let checkpoint = initialCheckpoint();
    checkpoint = markPage(checkpoint, 'presentations-commercialized', {
      page: 1,
      pageSize: 200,
      rowCount: 200,
      totalFilas: 20613,
    });
    checkpoint = markPage(checkpoint, 'supply', {
      page: 1,
      pageSize: 200,
      rowCount: 200,
      totalFilas: 931,
    });
    const restarted = restartPhase(checkpoint, 'supply');
    const supply = restarted.phases.find((phase) => phase.id === 'supply');
    const presentations = restarted.phases.find((phase) => phase.id === 'presentations-commercialized');
    assert.equal(supply?.nextPage, 1);
    assert.equal(supply?.expected, null);
    assert.equal(supply?.fetched, 0);
    assert.equal(presentations?.nextPage, 2);
    assert.equal(presentations?.fetched, 200);
  });

  it('reanuda en la página siguiente a la última confirmada', () => {
    let checkpoint = initialCheckpoint();
    checkpoint = markPage(checkpoint, 'presentations-commercialized', {
      page: 1,
      pageSize: 200,
      rowCount: 200,
      totalFilas: 400,
    });
    const phase = nextPhase(checkpoint);
    assert.ok(phase);
    assert.equal(phase.id, 'medicines-authorized');
    const presentations = checkpoint.phases.find((item) => item.id === 'presentations-commercialized');
    assert.equal(presentations?.nextPage, 2);
    assert.equal(presentations?.done, false);
  });
});

describe('mapeo CIMA', () => {
  it('clasifica sin receta, con receta y dato ausente', () => {
    const otc = mapPresentation({
      cn: '700693',
      nregistro: '42956',
      nombre: 'A.A.S. 500 mg COMPRIMIDOS , 20 comprimidos',
      receta: false,
      comerc: true,
      estado: { aut: -118458000000 },
    });
    assert.equal(otc.ok, true);
    if (otc.ok) assert.equal(otc.item.regulatoryClass, 'OTC');

    const prescription = mapPresentation({
      cn: '686580',
      nregistro: '42991',
      nombre: 'A.A.S. 100 mg COMPRIMIDOS, 30 comprimidos',
      receta: true,
      comerc: true,
      estado: { aut: 1 },
    });
    assert.equal(prescription.ok, true);
    if (prescription.ok) assert.equal(prescription.item.regulatoryClass, 'PRESCRIPTION');

    const missing = mapPresentation({
      cn: '700693',
      nregistro: '42956',
      nombre: 'Sin dato de receta',
      comerc: true,
    });
    assert.equal(missing.ok, true);
    if (missing.ok) {
      assert.equal(missing.item.regulatoryClass, 'UNKNOWN');
      assert.equal(missing.item.receta, null);
      assert.equal('ean' in missing.item, false);
    }
    const inherited = mapPresentation(
      {
        cn: '691212',
        nregistro: '39969',
        nombre: 'SEGURIL 40 mg COMPRIMIDOS , 10 comprimidos',
        comerc: false,
        estado: { rev: 1728478990000 },
      },
      true,
    );
    assert.equal(inherited.ok, true);
    if (inherited.ok) {
      assert.equal(inherited.item.regulatoryClass, 'PRESCRIPTION');
      assert.equal(inherited.item.receta, null);
    }
  });

  it('separa autorización y comercialización en suspendidos y revocados', () => {
    const suspended = mapMedicine({
      nregistro: '47622',
      nombre: 'TUSELIN',
      receta: false,
      comerc: true,
      estado: { aut: 1, susp: 2 },
    });
    assert.equal(suspended.ok, true);
    if (suspended.ok) {
      assert.equal(suspended.item.authorizationStatus, 'suspended');
      assert.equal(suspended.item.commercializationStatus, 'commercialized');
      assert.equal(suspended.item.regulatoryClass, 'OTC');
    }

    const revoked = mapMedicine({
      nregistro: '05312001',
      nombre: 'XYREM',
      receta: true,
      comerc: true,
      estado: { aut: 1, rev: 2 },
    });
    assert.equal(revoked.ok, true);
    if (revoked.ok) {
      assert.equal(revoked.item.nregistro, '05312001');
      assert.equal(revoked.item.authorizationStatus, 'revoked');
      assert.equal(revoked.item.commercializationStatus, 'commercialized');
    }
  });

  it('no fusiona presentaciones y rechaza un CN que no es texto oficial', () => {
    const first = mapPresentation({ cn: '700693', nregistro: '42956', nombre: 'Envase 20', receta: false });
    const second = mapPresentation({ cn: '700700', nregistro: '42956', nombre: 'Envase 30', receta: false });
    assert.equal(first.ok && second.ok, true);
    if (first.ok && second.ok) assert.notEqual(first.item.cn, second.item.cn);
    assert.deepEqual(normalizeCn(700693), { error: 'cn_required' });
    assert.equal(mapPresentation({ cn: '700693', nregistro: '700693', nombre: 'Colisión', receta: false }).ok, false);
  });

  it('marca contradicción de receta y no acepta una foto de otro registro', () => {
    const mapped = mapPresentation(
      {
        cn: '700693',
        nregistro: '42956',
        nombre: 'Presentación',
        receta: false,
        fotos: [
          { tipo: 'materialas', url: 'https://cima.aemps.es/cima/fotos/thumbnails/materialas/42956/42956_materialas.jpg', fecha: 1 },
          { tipo: 'formafarmac', url: 'https://cima.aemps.es/cima/fotos/thumbnails/formafarmac/99999/99999_formafarmac.jpg', fecha: 1 },
        ],
      },
      true,
    );
    assert.equal(mapped.ok, true);
    if (mapped.ok) {
      assert.equal(mapped.item.regulatoryClass, 'UNKNOWN');
      assert.equal(mapped.item.contradiction, 'receta');
      assert.equal(mapped.item.photos.length, 1);
      assert.equal(mapped.item.photos[0]?.kind, 'materialas');
      assert.equal(mapped.item.rejectedPhotos.length, 1);
    }
    assert.equal(
      photoBelongsToRegistration(
        'https://cima.aemps.es/cima/fotos/thumbnails/materialas/42956/42956_materialas.jpg',
        '42956',
      ),
      true,
    );
  });

  it('conserva el principio activo sin inventar la cantidad', () => {
    const mapped = mapMedicine({
      nregistro: '42956',
      nombre: 'A.A.S.',
      pactivos: 'ACETILSALICILICO ACIDO',
      principiosActivos: [{ nombre: 'ACETILSALICILICO ACIDO', orden: 1 }],
      atcs: [
        { codigo: 'N02B', nombre: 'Grupo', nivel: 3 },
        { codigo: 'N02BA01', nombre: 'Acido acetilsalicilico', nivel: 5 },
      ],
    });
    assert.equal(mapped.ok, true);
    if (mapped.ok) {
      assert.equal(mapped.item.activeIngredients, 'ACETILSALICILICO ACIDO');
      assert.equal(mapped.item.atcCode, 'N02BA01');
    }
  });

  it('no crea una referencia de suministro sin el indicador activo', () => {
    const mapped = mapSupply({ cn: '764522', nombre: 'AZITROMICINA', observ: 'Problema' });
    assert.equal(mapped.ok, false);
  });

  it('no envía a PostgreSQL una fecha anterior al año 1', () => {
    const mapped = mapMedicine({
      nregistro: '47622',
      nombre: 'Fecha antigua',
      receta: false,
      comerc: true,
      estado: { aut: -63115200000000 },
    });
    assert.equal(mapped.ok, true);
    if (mapped.ok) {
      assert.equal(mapped.item.authorizationStatus, 'authorized');
      assert.equal(mapped.item.authorizationAt, null);
      assert.equal(mapped.item.regulatoryClass, 'OTC');
    }
  });

  it('repite el mismo hash para la misma ficha', () => {
    const payload = { nregistro: '42956', nombre: 'A.A.S.', receta: false, comerc: true };
    const first = mapMedicine(payload);
    const second = mapMedicine(payload);
    assert.equal(first.ok && second.ok, true);
    if (first.ok && second.ok) assert.equal(first.item.contentHash, second.item.contentHash);
  });
});

describe('cliente CIMA', () => {
  it('reintenta un 503 y acepta un 204', async () => {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const client = new CimaClient({
      baseUrl: 'https://cima.test/cima/rest/',
      minIntervalMs: 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      fetch: async (url) => {
        calls.push(String(url));
        if (calls.length === 1) return new Response('', { status: 503 });
        return new Response(null, { status: 204 });
      },
    });
    const response = await client.get('medicamentos?autorizados=1&pagina=1');
    assert.equal(response.status, 204);
    assert.equal(calls.length, 2);
    assert.deepEqual(sleeps, [500]);
  });

  it('no reintenta un 400 y valida el listado', async () => {
    const client = new CimaClient({
      baseUrl: 'https://cima.test/cima/rest/',
      minIntervalMs: 0,
      sleep: async () => undefined,
      fetch: async () => new Response('no', { status: 400 }),
    });
    await assert.rejects(() => client.get('medicamento?nregistro=1'), /http_400/);
    const parsed = parseList({ totalFilas: 1, pagina: 1, tamanioPagina: 200, resultados: [{ nregistro: '1' }] });
    assert.equal(parsed.resultados.length, 1);
    assert.throws(() => parseList({ totalFilas: 1, resultados: [null] }), /invalid_list_row/);
  });
});

describe('migración 108', () => {
  it('no abre el candado ni toca los catálogos existentes', () => {
    assert.match(readFileSync('supabase/prepared/catalog-master/originales/108_catalog_cima_import_v1.sql', 'utf8'), /cima_import_refuses_shared_database/);
    assert.match(migration, /catalog_staging_requires_explicit_authorization/);
    assert.match(migration, /catalog_staging_database_mismatch/);
    assert.match(migration, /ean_forbidden/);
    assert.match(migration, /parapharmacy_forbidden_from_cima/);
    assert.doesNotMatch(migration, /alter table public\.pharmacy_products/i);
    assert.doesNotMatch(migration, /alter table public\.ff_master_catalog_products/i);
    assert.doesNotMatch(migration, /'published'/);
    assert.doesNotMatch(migration, /grant .* to anon/i);
    assert.doesNotMatch(migration, /ff_public_catalog_list_v1|ff_kiosk_create_order_v1/);
    assert.match(migration, /revoke all on function public\.ff_catalog_cima_apply\(uuid, jsonb\) from public/);
  });
});
