import { inflateRawSync } from 'node:zlib';

export type ZipEntry = { name: string; data: Buffer };

export function readZipEntries(bytes: Uint8Array): ZipEntry[] {
  const buf = Buffer.from(bytes);
  const entries: ZipEntry[] = [];
  let offset = 0;
  while (offset + 30 <= buf.length) {
    const signature = buf.readUInt32LE(offset);
    if (signature !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const compressed = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + compressed;
    if (dataEnd > buf.length) break;
    const packed = buf.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (method === 0) data = Buffer.from(packed);
    else if (method === 8) data = inflateRawSync(packed);
    else {
      offset = dataEnd;
      continue;
    }
    if (!name.endsWith('/')) entries.push({ name, data });
    offset = dataEnd;
  }
  return entries;
}

export function identifierFromFileName(name: string): string | null {
  const base = name.split('/').pop() ?? name;
  const stem = base.replace(/\.[^.]+$/, '');
  const digits = stem.replace(/[^\d]/g, '');
  if (/^\d{4,7}$/.test(digits) || /^\d{8}$/.test(digits) || /^\d{12,14}$/.test(digits)) {
    return digits;
  }
  const match = stem.match(/(\d{4,14})/);
  return match?.[1] ?? null;
}
