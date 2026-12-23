import { createHash } from 'node:crypto';

import { expandPhotosWithCrops } from './crop.ts';
import type { ExtractedPhoto, ImageKind } from './types.ts';
import { sha256Hex } from './untrusted.ts';

export type PreparedPhoto = ExtractedPhoto & {
  sha256: string;
  width: number | null;
  height: number | null;
  quality: 'ok' | 'low' | 'unknown';
  duplicateOf: string | null;
  thumb: Uint8Array;
  mobile: Uint8Array;
  kiosk: Uint8Array;
  sheet: Uint8Array;
};

export function preparePhotos(photos: ExtractedPhoto[]): PreparedPhoto[] {
  const seen = new Map<string, string>();
  return expandPhotosWithCrops(photos).map((photo) => {
    const sha256 = sha256Hex(photo.bytes);
    const size = readImageSize(photo.bytes, photo.mimeType);
    const quality = qualityOf(photo.bytes.byteLength, size.width, size.height);
    const duplicateOf = seen.get(sha256) ?? null;
    if (!duplicateOf) seen.set(sha256, sha256);
    return {
      ...photo,
      kind: refineKind(photo),
      sha256,
      width: size.width,
      height: size.height,
      quality,
      duplicateOf,
      thumb: photo.bytes,
      mobile: photo.bytes,
      kiosk: photo.bytes,
      sheet: photo.bytes,
    };
  });
}

export function assignPhotosToPresentations(
  presentations: Array<{ fields: Array<{ field: string; proposed: string | null }>; photos: ExtractedPhoto[]; locator: string }>,
  photos: PreparedPhoto[]
): void {
  for (const photo of photos) {
    if (photo.kind === 'logo' || photo.kind === 'decorative') continue;
    const locatorHits = presentations.filter((row) => row.locator === photo.locator);
    if (locatorHits.length === 1) {
      if (!locatorHits[0].photos.some((item) => item.fileName === photo.fileName)) {
        locatorHits[0].photos.push(photo);
      }
      continue;
    }
    if (photo.identifier) {
      const hits = presentations.filter((row) =>
        row.fields.some((field) => (field.field === 'cn' || field.field === 'ean') && field.proposed === photo.identifier)
      );
      if (hits.length === 1 && !hits[0].photos.some((item) => item.fileName === photo.fileName)) {
        hits[0].photos.push(photo);
      }
      continue;
    }
    const pageHits = presentations.filter((row) => photo.locator === row.locator || photo.locator.startsWith(`${row.locator} ·`));
    if (pageHits.length === 1 && !pageHits[0].photos.some((item) => item.fileName === photo.fileName)) {
      pageHits[0].photos.push(photo);
      continue;
    }
    if (photo.role === 'crop' && photo.cropConfidence != null && photo.cropConfidence < 0.7) {
      continue;
    }
  }
}

function refineKind(photo: ExtractedPhoto): ImageKind {
  const name = photo.fileName.toLowerCase();
  if (/logo/.test(name)) return 'logo';
  if (/gama|range|linea/.test(name)) return 'range';
  if (/tono|color|variant/.test(name)) return 'variant';
  if (/envase|pack/.test(name)) return 'packaging';
  return photo.kind;
}

function qualityOf(bytes: number, width: number | null, height: number | null): PreparedPhoto['quality'] {
  if (bytes < 3_000) return 'low';
  if (width != null && height != null && (width < 120 || height < 120)) return 'low';
  if (width != null && height != null) return 'ok';
  return 'unknown';
}

function readImageSize(bytes: Uint8Array, mime: string): { width: number | null; height: number | null } {
  const buf = Buffer.from(bytes);
  if (mime === 'image/png' && buf.length >= 24) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (mime === 'image/jpeg') {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      const size = buf.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
      }
      offset += 2 + size;
    }
  }
  return { width: null, height: null };
}

export function photoFingerprint(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
