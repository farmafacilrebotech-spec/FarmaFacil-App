import { extractPdfEmbeddedImages, extractPdfPresentations, extractPdfText, ocrPdfPages, pdfLooksScanned } from './extract-pdf.ts';
import { extractSpreadsheetCatalog } from './extract-spreadsheet.ts';
import { extractZipPhotos } from './extract-zip.ts';
import { fieldValue } from './fields.ts';
import { indexMaster, matchPresentation, proposedFieldChanges } from './match.ts';
import { enrichPresentation, type EnrichmentMode } from './enrich-fields.ts';
import { assignPhotosToPresentations, preparePhotos } from './photos.ts';
import { detectFormat, validateUpload } from './untrusted.ts';
import type { SpreadsheetLayoutOverride } from './xlsx-layout.ts';
import type { ExtractedPhoto, ExtractedPresentation, KnownMasterRef } from './types.ts';

export type AnalyzedCatalog = {
  format: string;
  scanned: boolean;
  pages: number;
  presentations: Array<ExtractedPresentation & {
    match: ReturnType<typeof matchPresentation>;
    changes: ReturnType<typeof proposedFieldChanges>;
  }>;
  photos: ReturnType<typeof preparePhotos>;
  summary: Record<string, number>;
};

export async function analyzeCatalogDocument(input: {
  name: string;
  bytes: Uint8Array;
  extraZip?: { name: string; bytes: Uint8Array } | null;
  known: KnownMasterRef[];
  layout?: SpreadsheetLayoutOverride | null;
  enrich?: boolean;
  enrichMode?: EnrichmentMode;
}): Promise<AnalyzedCatalog> {
  const valid = validateUpload({ name: input.name, bytes: input.bytes, role: 'catalog' });
  if (!valid.ok) throw new Error(valid.error);
  const format = detectFormat(input.name, input.bytes);
  let presentations: ExtractedPresentation[] = [];
  let photos: ExtractedPhoto[] = [];
  let pages = 1;
  let scanned = false;

  if (format === 'csv' || format === 'xlsx') {
    const extracted = await extractSpreadsheetCatalog({ name: input.name, bytes: input.bytes, layout: input.layout });
    presentations = extracted.presentations;
    photos = extracted.photos;
    pages = extracted.units;
  } else if (format === 'zip') {
    const extracted = extractZipPhotos(input.bytes);
    presentations = extracted.presentations;
    photos = extracted.photos;
  } else if (format === 'pdf') {
    const extracted = await extractPdfText(input.bytes);
    pages = Math.max(1, extracted.pages.length);
    scanned = pdfLooksScanned(extracted.pages);
    const pageTexts = scanned ? await ocrPdfPages(input.bytes, pages) : extracted.pages;
    presentations = extractPdfPresentations(pageTexts, scanned ? 'ocr' : 'pdf_text');
    photos = extractPdfEmbeddedImages(input.bytes);
  } else {
    throw new Error('Formato no admitido.');
  }

  if (input.extraZip) {
    const zipValid = validateUpload({ name: input.extraZip.name, bytes: input.extraZip.bytes, role: 'photo_zip' });
    if (!zipValid.ok) throw new Error(zipValid.error);
    const zip = extractZipPhotos(input.extraZip.bytes);
    photos = photos.concat(zip.photos);
  }

  const prepared = preparePhotos(photos);
  assignPhotosToPresentations(presentations, prepared);
  if (input.enrich !== false) {
    presentations = presentations.map((presentation) => enrichPresentation(presentation, input.enrichMode ?? 'conventional'));
  }

  const index = indexMaster(input.known);
  const seenCn = new Map<string, number>();
  const seenEan = new Map<string, number>();
  const analyzed = presentations.map((presentation) => {
    const match = matchPresentation(presentation, index, seenCn, seenEan);
    const current = match.matchId ? input.known.find((row) => row.id === match.matchId) ?? null : null;
    return { ...presentation, match, changes: proposedFieldChanges(presentation, current) };
  });

  return {
    format: String(format),
    scanned,
    pages,
    presentations: analyzed,
    photos: prepared,
    summary: summarize(analyzed, prepared),
  };
}

function summarize(
  rows: AnalyzedCatalog['presentations'],
  photos: AnalyzedCatalog['photos']
): Record<string, number> {
  return {
    detected: rows.length,
    existing: rows.filter((row) => row.match.status === 'existing').length,
    enriched: rows.filter((row) => row.match.status === 'enriched').length,
    new: rows.filter((row) => row.match.status === 'new').length,
    photos: photos.filter((photo) => !photo.duplicateOf && photo.role !== 'crop').length,
    crops: photos.filter((photo) => photo.role === 'crop').length,
    descriptions: rows.filter((row) => fieldValue(row.fields, 'descriptionFull') || fieldValue(row.fields, 'descriptionShort')).length,
    duplicates: rows.filter((row) => row.match.status === 'duplicate').length + photos.filter((photo) => photo.duplicateOf).length,
    conflicts: rows.filter((row) => row.match.status === 'conflict').length,
    review: rows.filter((row) => row.match.status === 'review').length,
    medicines: rows.filter((row) => row.match.medicineExcluded).length,
  };
}
