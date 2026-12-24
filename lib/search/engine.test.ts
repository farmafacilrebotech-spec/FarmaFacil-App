import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { FICTITIOUS_CATALOG } from './fixtures/fictitious-catalog.ts';
import { searchProducts } from './match.ts';
import { parseSearchQuery } from './parse-query.ts';
import { normalizeSearchText } from './normalize.ts';

function ids(query: string) {
  return searchProducts(FICTITIOUS_CATALOG, query).map((hit) => hit.item.id);
}

describe('motor de búsqueda compartido', () => {
  it('iguala champú Vichy en cualquier orden, tilde y prefijo', () => {
    const expected = ids('Champú Vichy');
    assert.ok(expected.includes('f1'));
    assert.deepEqual(ids('Vichy champú'), expected);
    assert.deepEqual(ids('chAMpu vichy'), expected);
    assert.ok(ids('Champu Vic').includes('f1'));
    assert.ok(ids('Vichy cham').includes('f1'));
    assert.ok(ids('Busco un champú de Vichy').includes('f1'));
  });

  it('encuentra profilácticos al buscar preservativos o condones', () => {
    const preservativos = ids('preservativos');
    const condones = ids('condones');
    assert.ok(preservativos.includes('f4'));
    assert.ok(preservativos.includes('f5'));
    assert.deepEqual(condones.sort(), preservativos.sort());
  });

  it('iguala pintauñas y esmalte, y pintalabios', () => {
    assert.deepEqual(ids('pintauñas').sort(), ids('esmalte').sort());
    assert.ok(ids('pintalabios').includes('f7'));
    assert.ok(ids('rimel').includes('f8'));
  });

  it('une pomada o crema sin duplicados', () => {
    const union = ids('Pomada o crema');
    assert.ok(union.includes('f12'));
    assert.ok(union.includes('f9'));
    assert.equal(new Set(union).size, union.length);
  });

  it('exige ambos términos en crema Vichy y admite dos marcas con o', () => {
    const vichy = ids('Crema Vichy');
    assert.ok(vichy.includes('f10'));
    assert.ok(!vichy.includes('f9'));
    const either = ids('Crema de Vichy o Avène');
    assert.ok(either.includes('f10'));
    assert.ok(either.includes('f18') || either.includes('f9'));
  });

  it('interpreta lenguaje natural de categoría', () => {
    assert.ok(ids('Producto para el pelo').some((id) => ['f1', 'f2', 'f3'].includes(id)));
    assert.ok(ids('Algo para los dientes').includes('f13'));
    assert.ok(ids('Líquido para lentillas').includes('f15'));
    assert.ok(ids('Maquillaje').includes('f6'));
    assert.ok(ids('Anticelu').includes('f17'));
  });

  it('prioriza códigos exactos y no usa IA', () => {
    assert.deepEqual(ids('8470001234567'), ['f20']);
    assert.equal(normalizeSearchText('Champú'), 'champu');
    assert.equal(parseSearchQuery('dolor de cabeza').clinical, true);
  });

  it('acepta tildes, plural, prefijo y error tipográfico razonable', () => {
    assert.ok(ids('champu').includes('f1'));
    assert.ok(ids('champús').includes('f1'));
    assert.ok(ids('hidratnte').includes('f9'));
    assert.ok(ids('kloran').includes('f3'));
  });

  it('evita coincidencias irrelevantes y recupera etiquetas comerciales', () => {
    const condones = ids('condones');
    assert.ok(condones.includes('f4'));
    assert.ok(!condones.includes('f21'));
    assert.ok(!condones.includes('f22'));
    assert.deepEqual(ids('pintauñas').sort(), ids('esmalte').sort());
    assert.ok(!ids('pintauñas').includes('f23'));
    assert.ok(ids('pintalabios').includes('f7'));
    assert.ok(ids('pintalabios').includes('f27'));
    assert.ok(!ids('pintalabios').includes('f24'));
    assert.ok(ids('rimel').includes('f8'));
    assert.ok(!ids('rimel').includes('f25'));
    assert.ok(ids('anticelu').includes('f17'));
    assert.ok(!ids('anticelu').includes('f26'));
    assert.ok(ids('Líquido para lentillas').includes('f28'));
    assert.ok(ids('crema').includes('f29'));
    assert.ok(ids('Maquillaje').includes('f7'));
    assert.ok(ids('Maquillaje').includes('f8'));
    assert.ok(ids('Maquillaje').includes('f30'));
  });

  it('interpreta consultas de parafarmacia en lenguaje natural', () => {
    assert.ok(ids('Quiero algo para limpiarme la cara').includes('f31'));
    assert.ok(ids('Busco agua micelar').includes('f31'));
    assert.ok(ids('Necesito un protector solar facial').includes('f32'));
    assert.ok(!ids('Necesito un protector solar facial').includes('f34'));
    assert.ok(ids('Busco un champú para cabello graso').includes('f33'));
    assert.ok(!ids('Busco un champú para cabello graso').includes('f34'));
    assert.ok(ids('Quiero un complemento para el cabello').includes('f34'));
    assert.ok(!ids('Quiero un complemento para el cabello').includes('f33'));
    assert.ok(ids('Busco una crema de noche').includes('f35'));
    assert.equal(parseSearchQuery('ibuprofeno').clinical, true);
    assert.ok(!ids('Quiero algo para limpiarme la cara').includes('f36'));
  });

  it('rinde con 50.000 referencias ficticias', () => {
    const big = Array.from({ length: 50000 }, (_, i) => ({
      id: `p${i}`,
      name: i === 12345 ? 'Champu Dercos Vichy 200 ml' : `Producto demo ${i}`,
      brand: i === 12345 ? 'Vichy' : 'Marca Demo',
      category: 'General',
    }));
    const start = Date.now();
    const hits = searchProducts(big, 'Vichy champu');
    const elapsed = Date.now() - start;
    assert.equal(hits[0]?.item.id, 'p12345');
    assert.ok(elapsed < 1500, `tardó ${elapsed} ms`);
  });
});
