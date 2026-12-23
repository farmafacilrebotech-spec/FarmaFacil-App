import { createHash } from 'node:crypto';

import { workbookHasMacro } from '../../import/spreadsheet.ts';
import { DOC_MAX_FILE_BYTES, type DocImportFormat } from './types.ts';

const PDF_MAGIC = Buffer.from('%PDF');
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function detectFormat(name: string, bytes: Uint8Array): DocImportFormat | 'docx' | 'image' | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf') || startsWith(bytes, PDF_MAGIC)) return 'pdf';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.zip')) return 'zip';
  if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')) {
    return 'image';
  }
  if (startsWith(bytes, ZIP_MAGIC) && lower.endsWith('.xlsx')) return 'xlsx';
  return null;
}

export function validateUpload(input: {
  name: string;
  bytes: Uint8Array;
  role: 'catalog' | 'authorization' | 'photo_zip';
}): { ok: true; format: DocImportFormat | 'image'; sha256: string } | { ok: false; error: string } {
  if (!input.name.trim()) return { ok: false, error: 'Falta el nombre del archivo.' };
  if (input.bytes.byteLength <= 0) return { ok: false, error: 'El archivo está vacío.' };
  if (input.bytes.byteLength > DOC_MAX_FILE_BYTES) {
    return { ok: false, error: 'El archivo supera el límite de 40 MB.' };
  }
  const format = detectFormat(input.name, input.bytes);
  if (format === 'docx') {
    return { ok: false, error: 'DOCX queda preparado para una fase posterior. Usa PDF, XLSX, CSV o ZIP.' };
  }
  if (!format) return { ok: false, error: 'Formato no admitido. Usa PDF, XLSX, CSV o ZIP de fotografías.' };
  if (input.role === 'photo_zip' && format !== 'zip') {
    return { ok: false, error: 'El paquete de fotografías debe ser un ZIP.' };
  }
  if (input.role === 'catalog' && format === 'image') {
    return { ok: false, error: 'Una fotografía suelta no es un catálogo. Inclúyela en un ZIP identificado por CN o EAN.' };
  }
  if ((format === 'xlsx' || format === 'zip') && !startsWith(input.bytes, ZIP_MAGIC)) {
    return { ok: false, error: 'El archivo comprimido no es válido.' };
  }
  if (format === 'pdf' && !startsWith(input.bytes, PDF_MAGIC)) {
    return { ok: false, error: 'El PDF no es válido.' };
  }
  if (format === 'xlsx' && workbookHasMacro(input.bytes, input.name)) {
    return { ok: false, error: 'El libro contiene macros y no se procesa.' };
  }
  if (containsDangerousPayload(input.bytes, format)) {
    return { ok: false, error: 'El documento incluye instrucciones o contenido activo y se rechaza.' };
  }
  return { ok: true, format: format === 'image' ? 'image' : format, sha256: sha256Hex(input.bytes) };
}

export function neutralizeDocumentText(raw: string): { text: string; unsafe: boolean } {
  const text = raw.replace(/\u0000/g, ' ').replace(/^\uFEFF/, '').trim();
  if (!text) return { text: '', unsafe: false };
  if (/^[=@]/.test(text) || /cmd\s*\|/i.test(text) || /<script/i.test(text)) {
    return { text: '', unsafe: true };
  }
  return { text, unsafe: false };
}

export function keepIdentifierText(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (/^\d+\.0+$/.test(text)) return text.replace(/\.0+$/, '');
  if (/e\+/i.test(text)) return null;
  return text.replace(/\s+/g, '');
}

function startsWith(bytes: Uint8Array, magic: Buffer): boolean {
  if (bytes.byteLength < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

function containsDangerousPayload(bytes: Uint8Array, format: string): boolean {
  if (format === 'csv') {
    const sample = Buffer.from(bytes.subarray(0, 4000)).toString('utf8');
    return /<script|javascript:|cmd\s*\|/i.test(sample);
  }
  if (format === 'pdf') {
    const sample = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, 200_000))).toString('latin1');
    return /\/JavaScript|\/JS\s|\/Launch|\/SubmitForm|\/RichMedia/i.test(sample);
  }
  return false;
}

export function looksLikeImage(bytes: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (startsWith(bytes, PNG_MAGIC)) return 'image/png';
  if (startsWith(bytes, JPEG_MAGIC)) return 'image/jpeg';
  return null;
}
