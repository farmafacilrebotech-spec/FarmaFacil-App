#!/usr/bin/env node
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { encodePng } from '../../lib/catalog/doc-import/image-codec.ts';

const outDir = resolve('docs/entregas/2026-12-23-validacion-ia-catalogo');
mkdirSync(outDir, { recursive: true });

function paint(data, width, x, y, w, h, color) {
  for (let row = y; row < y + h; row += 1) {
    for (let col = x; col < x + w; col += 1) {
      const i = (row * width + col) * 4;
      data[i] = color[0];
      data[i + 1] = color[1];
      data[i + 2] = color[2];
      data[i + 3] = 255;
    }
  }
}

function solid(width, height, color) {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  paint(data, width, 24, 20, width - 48, height - 40, color);
  return encodePng({ width, height, data });
}

function groupPhoto() {
  const width = 240;
  const height = 120;
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  paint(data, width, 20, 20, 70, 80, [20, 90, 160]);
  paint(data, width, 140, 18, 70, 84, [180, 40, 40]);
  return encodePng({ width, height, data });
}

function buildStoredZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(entry.data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, entry.data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(entry.data.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + entry.data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const photos = [
  { name: '990001.png', data: Buffer.from(solid(160, 180, [40, 120, 180])) },
  { name: '990002.png', data: Buffer.from(solid(160, 180, [40, 140, 90])) },
  { name: '990004.png', data: Buffer.from(solid(160, 180, [180, 120, 40])) },
  { name: '990008.png', data: Buffer.from(solid(160, 180, [90, 90, 180])) },
  { name: '990010.png', data: Buffer.from(solid(160, 180, [160, 60, 120])) },
  { name: 'grupo-solar.png', data: Buffer.from(groupPhoto()) },
];
for (const photo of photos) writeFileSync(resolve(outDir, photo.name), photo.data);
writeFileSync(resolve(outDir, 'fotos-ficticio-ia-10.zip'), buildStoredZip(photos));
console.log(JSON.stringify({ photos: photos.map((item) => item.name), zip: 'fotos-ficticio-ia-10.zip' }));
