import { cropRaster, decodeImage, encodeJpeg, encodePng, type RasterImage } from './image-codec.ts';
import type { ExtractedPhoto } from './types.ts';

export type ProductCrop = {
  box: { x: number; y: number; width: number; height: number };
  confidence: number;
  bytes: Uint8Array;
  mimeType: string;
};

const MIN_SIDE = 48;
const MAX_CROPS = 24;

export function detectProductCrops(photo: ExtractedPhoto): ProductCrop[] {
  const raster = decodeImage(photo.bytes, photo.mimeType);
  if (!raster) return [];
  if (raster.width < MIN_SIDE * 2 && raster.height < MIN_SIDE * 2) return [];
  const boxes = segmentProducts(raster);
  if (boxes.length <= 1) {
    const framed = improveFraming(raster, { x: 0, y: 0, width: raster.width, height: raster.height });
    if (framed.width >= raster.width - 2 && framed.height >= raster.height - 2) return [];
    return [toCrop(raster, framed, 0.62, photo.mimeType)];
  }
  return boxes.slice(0, MAX_CROPS).map((box) => toCrop(raster, improveFraming(raster, box), box.confidence, photo.mimeType));
}

export function expandPhotosWithCrops(photos: ExtractedPhoto[]): ExtractedPhoto[] {
  const expanded: ExtractedPhoto[] = [];
  for (const photo of photos) {
    expanded.push({ ...photo, role: photo.role ?? 'original', originalFileName: photo.originalFileName ?? photo.fileName });
    if (photo.skipCrop) continue;
    const crops = detectProductCrops(photo);
    crops.forEach((crop, index) => {
      expanded.push({
        fileName: `${photo.fileName.replace(/\.[^.]+$/, '')}-recorte-${index + 1}.${crop.mimeType === 'image/png' ? 'png' : 'jpg'}`,
        mimeType: crop.mimeType,
        bytes: crop.bytes,
        kind: photo.kind === 'logo' || photo.kind === 'decorative' ? photo.kind : 'product',
        locator: `${photo.locator} · recorte ${index + 1}`,
        identifier: photo.identifier,
        originalFileName: photo.fileName,
        cropBox: crop.box,
        pageLabel: photo.pageLabel ?? photo.locator,
        cropConfidence: crop.confidence,
        role: 'crop',
      });
    });
  }
  return expanded;
}

function segmentProducts(image: RasterImage): Array<{ x: number; y: number; width: number; height: number; confidence: number }> {
  const background = sampleBackground(image);
  const visited = new Uint8Array(image.width * image.height);
  const boxes: Array<{ x: number; y: number; width: number; height: number; confidence: number }> = [];
  const step = image.width * image.height > 1_200_000 ? 2 : 1;
  for (let y = 0; y < image.height; y += step) {
    for (let x = 0; x < image.width; x += step) {
      const idx = y * image.width + x;
      if (visited[idx] || isBackground(image, x, y, background)) continue;
      const box = flood(image, visited, x, y, background, step);
      if (box.width < MIN_SIDE || box.height < MIN_SIDE) continue;
      const area = box.width * box.height;
      if (area < image.width * image.height * 0.012) continue;
      if (area > image.width * image.height * 0.92) continue;
      boxes.push({ ...box, confidence: confidenceOf(box, image) });
    }
  }
  return mergeNearby(boxes).sort((a, b) => a.y - b.y || a.x - b.x);
}

function flood(
  image: RasterImage,
  visited: Uint8Array,
  startX: number,
  startY: number,
  background: [number, number, number],
  step: number
) {
  let minX = startX;
  let minY = startY;
  let maxX = startX;
  let maxY = startY;
  const stack = [[startX, startY]];
  while (stack.length) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    const idx = y * image.width + x;
    if (visited[idx]) continue;
    visited[idx] = 1;
    if (isBackground(image, x, y, background)) continue;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    stack.push([x + step, y], [x - step, y], [x, y + step], [x, y - step]);
  }
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

function improveFraming(
  image: RasterImage,
  box: { x: number; y: number; width: number; height: number }
) {
  const padX = Math.max(4, Math.round(box.width * 0.04));
  const padY = Math.max(4, Math.round(box.height * 0.04));
  const x = Math.max(0, box.x - padX);
  const y = Math.max(0, box.y - padY);
  const right = Math.min(image.width, box.x + box.width + padX);
  const bottom = Math.min(image.height, box.y + box.height + padY);
  return { x, y, width: right - x, height: bottom - y };
}

function mergeNearby(
  boxes: Array<{ x: number; y: number; width: number; height: number; confidence: number }>
) {
  const merged = [...boxes];
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < merged.length; i += 1) {
      for (let j = i + 1; j < merged.length; j += 1) {
        if (!overlaps(merged[i], merged[j], 12)) continue;
        merged[i] = union(merged[i], merged[j]);
        merged.splice(j, 1);
        changed = true;
        break;
      }
    }
  }
  return merged;
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  gap: number
) {
  return a.x - gap < b.x + b.width && a.x + a.width + gap > b.x && a.y - gap < b.y + b.height && a.y + a.height + gap > b.y;
}

function union(
  a: { x: number; y: number; width: number; height: number; confidence: number },
  b: { x: number; y: number; width: number; height: number; confidence: number }
) {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const bottom = Math.max(a.y + a.height, b.y + b.height);
  return { x, y, width: right - x, height: bottom - y, confidence: Math.min(a.confidence, b.confidence) };
}

function sampleBackground(image: RasterImage): [number, number, number] {
  const points = [
    [0, 0],
    [image.width - 1, 0],
    [0, image.height - 1],
    [image.width - 1, image.height - 1],
  ];
  const rgb = points.map(([x, y]) => pixel(image, x, y));
  return [
    Math.round(rgb.reduce((sum, item) => sum + item[0], 0) / rgb.length),
    Math.round(rgb.reduce((sum, item) => sum + item[1], 0) / rgb.length),
    Math.round(rgb.reduce((sum, item) => sum + item[2], 0) / rgb.length),
  ];
}

function isBackground(image: RasterImage, x: number, y: number, background: [number, number, number]) {
  const [r, g, b, a] = pixel(image, x, y);
  if (a < 24) return true;
  const distance = Math.abs(r - background[0]) + Math.abs(g - background[1]) + Math.abs(b - background[2]);
  return distance < 42;
}

function pixel(image: RasterImage, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

function confidenceOf(box: { width: number; height: number }, image: RasterImage) {
  const ratio = (box.width * box.height) / (image.width * image.height);
  if (ratio > 0.08 && ratio < 0.55) return 0.78;
  if (ratio >= 0.55) return 0.58;
  return 0.5;
}

function toCrop(
  image: RasterImage,
  box: { x: number; y: number; width: number; height: number },
  confidence: number,
  mimeType: string
): ProductCrop {
  const cropped = cropRaster(image, box);
  const png = mimeType === 'image/png';
  return {
    box,
    confidence,
    bytes: png ? encodePng(cropped) : encodeJpeg(cropped),
    mimeType: png ? 'image/png' : 'image/jpeg',
  };
}
