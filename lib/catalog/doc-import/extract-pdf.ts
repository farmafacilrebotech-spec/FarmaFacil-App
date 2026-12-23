import { findIdentifiersInText, isMedicineHint, literalIdentifier, literalText, normalizedName, parseRecommendedPrice } from './fields.ts';
import { looksLikeImage } from './untrusted.ts';
import type { ExtractedPhoto, ExtractedPresentation } from './types.ts';
import { DOC_MAX_PDF_PAGES } from './types.ts';

export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; pages: string[] }> {
  const mod = (await import('pdf-parse')) as {
    PDFParse?: new (opts: { data: Buffer | Uint8Array }) => {
      getText: () => Promise<{ text?: string; pages?: Array<{ text?: string }> }>;
      destroy?: () => Promise<void> | void;
    };
  };
  if (!mod.PDFParse) throw new Error('pdf-parse unavailable');
  const parser = new mod.PDFParse({ data: bytes });
  try {
    const result = await parser.getText();
    const text = String(result.text ?? '').replace(/\u0000/g, ' ');
    const pages = Array.isArray(result.pages) && result.pages.length
      ? result.pages.map((page) => String(page.text ?? ''))
      : splitPages(text);
    return { text, pages: pages.slice(0, DOC_MAX_PDF_PAGES) };
  } finally {
    try {
      await parser.destroy?.();
    } catch {
      /* ignore */
    }
  }
}

export function pdfLooksScanned(pages: string[]): boolean {
  const useful = pages.join(' ').replace(/\s+/g, ' ').trim();
  return useful.length < 40;
}

export function extractPdfPresentations(pages: string[], method: 'pdf_text' | 'ocr'): ExtractedPresentation[] {
  const presentations: ExtractedPresentation[] = [];
  let rowIndex = 0;
  pages.forEach((page, pageIndex) => {
    const locatorBase = `pág. ${pageIndex + 1}`;
    const blocks = splitProductBlocks(page);
    for (const block of blocks) {
      const ids = findIdentifiersInText(block);
      if (!ids.cns.length && !ids.eans.length) continue;
      const cn = ids.cns[0] ?? null;
      const ean = ids.eans[0] ?? null;
      const name = guessName(block, cn, ean);
      const locator = `${locatorBase} · ${cn ?? ean}`;
      const fields = [
        literalIdentifier('cn', cn, method, locator),
        literalIdentifier('ean', ean, method, locator),
        literalText('nameOriginal', name, method, locator, 0.75),
        literalText('descriptionFull', clipDescription(block, name), method, locator, 0.55),
        recommendedPriceFromText(block, locator, method),
      ].filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (name) fields.push(normalizedName(name, method, locator));
      if (isMedicineHint(block)) {
        fields.push({
          field: 'keywords',
          original: 'medicamento',
          proposed: 'medicamento',
          method,
          origin: 'literal',
          confidence: 0.8,
          locator,
        });
      }
      presentations.push({ rowIndex, locator, fields, photos: [] });
      rowIndex += 1;
    }
  });
  return presentations;
}

export function extractPdfEmbeddedImages(bytes: Uint8Array): ExtractedPhoto[] {
  const buf = Buffer.from(bytes);
  const photos: ExtractedPhoto[] = [];
  let offset = 0;
  let index = 0;
  while (offset < buf.length - 3) {
    if (buf[offset] === 0xff && buf[offset + 1] === 0xd8 && buf[offset + 2] === 0xff) {
      const end = buf.indexOf(Buffer.from([0xff, 0xd9]), offset + 3);
      if (end > offset) {
        const slice = buf.subarray(offset, end + 2);
        if (slice.length > 800) {
          photos.push({
            fileName: `pdf-imagen-${index + 1}.jpg`,
            mimeType: 'image/jpeg',
            bytes: slice,
            kind: classifyLooseImage(slice.length),
            locator: `pdf-stream-${index + 1}`,
            identifier: null,
          });
          index += 1;
        }
        offset = end + 2;
        continue;
      }
    }
    if (buf[offset] === 0x89 && buf[offset + 1] === 0x50 && buf[offset + 2] === 0x4e && buf[offset + 3] === 0x47) {
      const endMarker = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
      const end = buf.indexOf(endMarker, offset + 8);
      if (end > offset) {
        const slice = buf.subarray(offset, end + 8);
        if (slice.length > 400 && looksLikeImage(slice)) {
          photos.push({
            fileName: `pdf-imagen-${index + 1}.png`,
            mimeType: 'image/png',
            bytes: slice,
            kind: classifyLooseImage(slice.length),
            locator: `pdf-stream-${index + 1}`,
            identifier: null,
          });
          index += 1;
        }
        offset = end + 8;
        continue;
      }
    }
    offset += 1;
  }
  return photos;
}

export async function ocrPdfPages(bytes: Uint8Array, pageCount: number): Promise<string[]> {
  try {
    const tesseractModule = 'tesseract.js';
    const tesseract = await import(tesseractModule) as { recognize: (image: Buffer, lang: string) => Promise<{ data: { text?: string } }> };
    const images = extractPdfEmbeddedImages(bytes);
    if (!images.length) return Array.from({ length: pageCount }, () => '');
    const pages: string[] = [];
    for (const image of images.slice(0, DOC_MAX_PDF_PAGES)) {
      const result = await tesseract.recognize(Buffer.from(image.bytes), 'spa');
      pages.push(String(result.data.text ?? ''));
    }
    return pages;
  } catch {
    return Array.from({ length: Math.max(1, pageCount) }, () => '');
  }
}

function splitPages(text: string): string[] {
  const parts = text.split(/\f/);
  return parts.length > 1 ? parts : [text];
}

function splitProductBlocks(page: string): string[] {
  const lines = page.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const blocks: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    const ids = findIdentifiersInText(line);
    if ((ids.cns.length || ids.eans.length) && current.length) {
      blocks.push(current.join('\n'));
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current.join('\n'));
  return blocks.filter((block) => {
    const ids = findIdentifiersInText(block);
    return ids.cns.length + ids.eans.length > 0;
  });
}

function guessName(block: string, cn: string | null, ean: string | null): string | null {
  const lines = block.split(/\n/).map((line) => line.trim()).filter(Boolean);
  for (const line of lines) {
    const stripped = line.replace(cn ?? '', '').replace(ean ?? '', '').replace(/\bCN\b|\bEAN\b|\bGTIN\b/gi, '').trim();
    if (stripped.length >= 4 && /[A-Za-zÁÉÍÓÚáéíóúñ]/.test(stripped) && !/^\d+([.,]\d+)?\s*€?$/.test(stripped)) {
      return stripped.slice(0, 180);
    }
  }
  return null;
}

function recommendedPriceFromText(block: string, locator: string, method: 'pdf_text' | 'ocr') {
  const match = block.match(/\b(?:pvpr|pvp recomendado|precio recomendado(?: fabricante)?)\b[:\s]*([0-9]+(?:[.,][0-9]{1,2})?)/i);
  const parsed = parseRecommendedPrice(match?.[1] ?? null);
  if (!parsed) return null;
  return {
    field: 'recommendedPrice' as const,
    original: match?.[0] ?? parsed,
    proposed: parsed,
    method,
    origin: 'literal' as const,
    confidence: 0.8,
    locator,
  };
}

function clipDescription(block: string, name: string | null): string | null {
  const text = block.replace(name ?? '', '').replace(/\s+/g, ' ').trim();
  if (text.length < 24) return null;
  if (/\b(pvp|precio|€|dto|descuento)\b/i.test(text) && text.length < 80) return null;
  return text.slice(0, 600);
}

function classifyLooseImage(size: number): ExtractedPhoto['kind'] {
  if (size < 4_000) return 'logo';
  if (size < 12_000) return 'decorative';
  return 'product';
}
