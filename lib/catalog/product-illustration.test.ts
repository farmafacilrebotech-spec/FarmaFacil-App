import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { resolveMasterCategoryIcon } from './category-icons.ts';
import { getValidatedMasterRows } from './master-catalog.ts';
import {
  countIllustrationCoverage,
  PRODUCT_FORMAT_SLUGS,
  PRODUCT_ILLUSTRATION_PLACEHOLDER,
  resolveCatalogProductVisual,
  resolveProductIllustration,
} from './product-illustration.ts';
import { resolveCatalogCategoryIcon } from './taxonomy.ts';

function categoryFallback(category: string | null) {
  const icon =
    resolveCatalogCategoryIcon(category) ?? resolveMasterCategoryIcon(category);
  return icon ? { src: icon.iconSrc, slug: icon.slug } : null;
}

function resolve(input: {
  name: string;
  category: string | null;
  subcategory: string | null;
  imageUrl?: string | null;
}) {
  return resolveCatalogProductVisual(input);
}

describe('product illustration resolver', () => {
  it('asigna formatos específicos sin confundir categorías', () => {
    const spray = resolve({
      name: 'Protector solar en spray SPF 30',
      category: 'Protección solar',
      subcategory: 'Formatos específicos',
    });
    assert.equal(spray.kind, 'format');
    assert.equal(spray.slug, 'spray');

    const termo = resolve({
      name: 'Termómetro digital',
      category: 'Primeros auxilios y cuidado en casa',
      subcategory: 'Medición y cuidado en casa',
    });
    assert.equal(termo.slug, 'termometro');

    const menstrual = resolve({
      name: 'Compresa higiénica normal',
      category: 'Bienestar y cuidado estacional',
      subcategory: 'Higiene menstrual',
    });
    assert.equal(menstrual.slug, 'higiene-menstrual');
  });

  it('prioriza imagen específica, luego formato, luego categoría', () => {
    const specific = resolve({
      name: 'Bastoncillos infantiles',
      category: 'Bebé e infantil',
      subcategory: null,
      imageUrl: '/images/productos/bastoncillos.png',
    });
    assert.equal(specific.kind, 'product');
    assert.equal(specific.src, '/images/productos/bastoncillos.png');

    const bastoncillos = resolve({
      name: 'Bastoncillos infantiles',
      category: 'Bebé e infantil',
      subcategory: null,
    });
    assert.equal(bastoncillos.kind, 'format');
    assert.equal(bastoncillos.slug, 'bastoncillos');

    const facial = resolve({
      name: 'Producto facial genérico sin envase claro',
      category: 'Cuidado facial',
      subcategory: 'Cuidado cosmético específico',
    });
    assert.equal(facial.kind, 'category');
  });

  it('la ficha y la tarjeta usan la misma ilustración para taxonomía 26', () => {
    const card = resolveCatalogProductVisual({
      name: 'Bastoncillos infantiles',
      category: 'Bebé e infantil',
      subcategory: null,
    });
    const detail = resolveCatalogProductVisual({
      name: 'Bastoncillos infantiles',
      category: 'Bebé e infantil',
      subcategory: null,
    });
    assert.equal(card.src, detail.src);
    assert.notEqual(card.kind, 'placeholder');
  });

  it('usa placeholder si la categoría no es del maestro', () => {
    const unknown = resolveProductIllustration(
      {
        name: 'Artículo desconocido',
        category: 'Categoría inventada',
        subcategory: null,
      },
      null
    );
    assert.equal(unknown.kind, 'placeholder');
    assert.equal(unknown.src, PRODUCT_ILLUSTRATION_PLACEHOLDER);
  });

  it('jarabe infantil no usa ilustración de pañal/biberón', () => {
    const jarabe = resolve({
      name: 'JARABE INFANTIL PARA LA TOS 120 ML',
      category: 'Bebé y maternidad',
      subcategory: null,
    });
    assert.notEqual(jarabe.slug, 'cuidado-infantil');
    assert.notEqual(jarabe.slug, 'biberon');
    assert.equal(jarabe.slug, 'jarabe');
  });

  it('no asigna formato por coincidencias parciales', () => {
    const crema = resolve({
      name: 'Crema corporal',
      category: 'Higiene personal',
      subcategory: null,
    });
    assert.equal(crema.slug, 'crema');

    const labial = resolve({
      name: 'Bálsamo labial sin protección solar',
      category: 'Dermocosmética',
      subcategory: null,
    });
    assert.equal(labial.slug, 'balsamo-labial');

    const biberon = resolve({
      name: 'Biberón',
      category: 'Bebé e infantil',
      subcategory: null,
    });
    assert.equal(biberon.slug, 'biberon');

    const cremaPanal = resolve({
      name: 'Crema para el cambio de pañal',
      category: 'Bebé e infantil',
      subcategory: null,
    });
    assert.equal(cremaPanal.slug, 'crema');

    const panales = resolve({
      name: 'Pañales',
      category: 'Bebé e infantil',
      subcategory: null,
    });
    assert.equal(panales.slug, 'panal');

    const sinJabon = resolve({
      name: 'Limpiador corporal sin jabón',
      category: 'Higiene personal',
      subcategory: null,
    });
    assert.notEqual(sinJabon.slug, 'jabon');
  });

  it('archivos format y placeholder existen, son SVG y no llevan PNG embebido', () => {
    const root = process.cwd();
    for (const slug of PRODUCT_FORMAT_SLUGS) {
      const path = join(
        root,
        'public/images/catalog-proposal/formats',
        `${slug}.svg`
      );
      assert.equal(existsSync(path), true, path);
      const svg = readFileSync(path, 'utf8');
      assert.equal(svg.includes('data:image'), false, path);
      assert.match(svg, /viewBox="0 0 128 128"/);
    }
    const placeholder = join(root, 'public', PRODUCT_ILLUSTRATION_PLACEHOLDER.slice(1));
    assert.equal(existsSync(placeholder), true);
  });

  it('cubre los 100 del maestro con format o category (sin placeholder masivo)', () => {
    const rows = getValidatedMasterRows().map((r) => ({
      name: r.generic_product_type,
      category: r.category_name,
      subcategory: r.subcategory_name,
    }));
    const cov = countIllustrationCoverage(rows, categoryFallback);
    assert.equal(cov.total, 100);
    assert.equal(cov.placeholder, 0);
    assert.ok(cov.format > 0);
    assert.equal(cov.format + cov.category, 100);
  });
});
