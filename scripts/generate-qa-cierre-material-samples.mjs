/**
 * Muestras PDF (cierre QA 27/11/2026): A5 cover, pliego 4, ad A4/A3, pack 3 págs.
 * Fondos desde disco (sin DOM). QR STAGING + marca PRUEBA-STAGING.
 *
 *   node --import tsx scripts/generate-qa-cierre-material-samples.mjs
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';

const require = createRequire(import.meta.url);
const { jsPDF } = require('jspdf');
const QRCode = require('qrcode');

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT = resolve(homedir(), 'Desktop', 'farmafacil-qa-cierre-2026-11-27', 'material');

process.chdir(ROOT);

const {
  drawPharmacyQrPosterFromTemplate,
  drawPosterQr,
} = await import('../lib/pharmacies/pharmacy-qr-poster.ts');
const { drawPharmacyFlyerSheetPages } = await import(
  '../lib/pharmacies/pharmacy-flyer-sheet.ts'
);
const { drawPharmacyAdPoster } = await import(
  '../lib/pharmacies/pharmacy-ad-poster.ts'
);
const {
  pharmacyAccessCartelLayout,
  pharmacyFlyerLayout,
  pharmacyAdPosterLayout,
  POSTER_PAGE_MM,
} = await import('../lib/pharmacies/pharmacy-qr-poster-layout.ts');
const { FLYER_SHEET_PAGE_MM } = await import(
  '../lib/pharmacies/pharmacy-flyer-sheet-grid.ts'
);
const { drawStagingWatermark } = await import(
  '../lib/pharmacies/pharmacy-poster-pdf-helpers.ts'
);

function fileDataUrl(relFromPublic, mime) {
  const abs = resolve(ROOT, 'public', relFromPublic.replace(/^\//, ''));
  return `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
}

function loadBg(layout) {
  const src = layout.backgroundSrc;
  const mime =
    src.endsWith('.jpg') || src.endsWith('.jpeg') ? 'image/jpeg' : 'image/png';
  return fileDataUrl(src, mime);
}

async function qrFor(url, px = 1400) {
  return QRCode.toDataURL(url, {
    width: px,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0B0B0B', light: '#ffffff' },
  });
}

const samples = [
  {
    id: 'fase7',
    pharmacyName: 'TEST Fase7 QR Requests 20261021',
    publicUrl: 'https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr',
  },
  {
    id: 'nombre-largo',
    pharmacyName:
      'Farmacia Comunitaria San Isidro del Valle de los Olivos y Hermanos Martínez López',
    publicUrl: 'https://farmafacil-staging.vercel.app/e/nombrelargoqa01',
  },
];

mkdirSync(OUT, { recursive: true });

for (const s of samples) {
  const accessLayout = pharmacyAccessCartelLayout();
  const flyerLayout = pharmacyFlyerLayout();
  const adA4 = pharmacyAdPosterLayout('a4');
  const adA3 = pharmacyAdPosterLayout('a3');
  const accessBg = loadBg(accessLayout);
  const flyerBg = loadBg(flyerLayout);
  const adBg = loadBg(adA4); // same art for A3
  const qr = await qrFor(s.publicUrl, 1400);
  const qrAd = await qrFor(s.publicUrl, 1200);
  const qrAd3 = await qrFor(s.publicUrl, 1600);

  // A5 acceso
  {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [accessLayout.page.widthMm, accessLayout.page.heightMm],
      compress: true,
    });
    await drawPharmacyQrPosterFromTemplate(doc, {
      pharmacyName: s.pharmacyName,
      backgroundDataUrl: accessBg,
      qrDataUrl: qr,
      layout: accessLayout,
      stagingWatermark: true,
    });
    writeFileSync(resolve(OUT, `${s.id}-acceso-a5.pdf`), Buffer.from(doc.output('arraybuffer')));
  }

  // Pliego 4 flyers
  {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [FLYER_SHEET_PAGE_MM.widthMm, FLYER_SHEET_PAGE_MM.heightMm],
      compress: true,
    });
    const drawn = await drawPharmacyFlyerSheetPages(doc, {
      pharmacyName: s.pharmacyName,
      assets: { backgroundDataUrl: flyerBg, qrDataUrl: qr, logo: null },
      count: 4,
      staging: true,
    });
    writeFileSync(
      resolve(OUT, `${s.id}-pliego-4-flyers-a4.pdf`),
      Buffer.from(doc.output('arraybuffer'))
    );
    console.log(`${s.id} pliego pages=${drawn.pages}`);
  }

  // Carteles publicitarios
  for (const [fmt, layout, q] of [
    ['a4', adA4, qrAd],
    ['a3', adA3, qrAd3],
  ]) {
    const page = POSTER_PAGE_MM[fmt];
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [page.widthMm, page.heightMm],
      compress: true,
    });
    await drawPharmacyAdPoster(doc, {
      pharmacyName: s.pharmacyName,
      qrDataUrl: q,
      backgroundDataUrl: adBg,
      format: fmt,
      layout,
      stagingWatermark: true,
    });
    writeFileSync(
      resolve(OUT, `${s.id}-cartel-pub-${fmt}.pdf`),
      Buffer.from(doc.output('arraybuffer'))
    );
  }

  // Pack 3 páginas: A5 + pliego + ad A4
  {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [accessLayout.page.widthMm, accessLayout.page.heightMm],
      compress: true,
    });
    await drawPharmacyQrPosterFromTemplate(doc, {
      pharmacyName: s.pharmacyName,
      backgroundDataUrl: accessBg,
      qrDataUrl: qr,
      layout: accessLayout,
      stagingWatermark: true,
    });
    doc.addPage([210, 297], 'portrait');
    await drawPharmacyFlyerSheetPages(doc, {
      pharmacyName: s.pharmacyName,
      assets: { backgroundDataUrl: flyerBg, qrDataUrl: qr, logo: null },
      count: 4,
      staging: true,
    });
    doc.addPage([adA4.page.widthMm, adA4.page.heightMm], 'portrait');
    await drawPharmacyAdPoster(doc, {
      pharmacyName: s.pharmacyName,
      qrDataUrl: qrAd,
      backgroundDataUrl: adBg,
      format: 'a4',
      layout: adA4,
      stagingWatermark: true,
    });
    const pages = doc.getNumberOfPages();
    writeFileSync(
      resolve(OUT, `${s.id}-pack-bienvenida.pdf`),
      Buffer.from(doc.output('arraybuffer'))
    );
    console.log(`${s.id} pack pages=${pages}`);
    if (pages !== 3) throw new Error(`pack pages expected 3, got ${pages}`);
  }
}

console.log(`OK → ${OUT}`);
