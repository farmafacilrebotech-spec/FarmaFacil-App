import { looksLikeNationalCode } from '../../pharmacies/product-import-validate.ts';
import { gtinCheckDigitOk } from '../universal-import.ts';
import { literalIdentifier, literalText, normalizedName } from './fields.ts';
import { looksLikeImage } from './untrusted.ts';
import { identifierFromFileName, readZipEntries } from './zip.ts';
import type { ExtractedPhoto, ExtractedPresentation } from './types.ts';

export function extractZipPhotos(bytes: Uint8Array): {
  presentations: ExtractedPresentation[];
  photos: ExtractedPhoto[];
} {
  const photos: ExtractedPhoto[] = [];
  const presentations: ExtractedPresentation[] = [];
  const entries = readZipEntries(bytes);
  let rowIndex = 0;
  for (const entry of entries) {
    const mime = looksLikeImage(entry.data);
    if (!mime) continue;
    const identifier = identifierFromFileName(entry.name);
    const photo: ExtractedPhoto = {
      fileName: entry.name.split('/').pop() ?? entry.name,
      mimeType: mime,
      bytes: entry.data,
      kind: 'product',
      locator: entry.name,
      identifier,
    };
    photos.push(photo);
    if (!identifier) continue;
    const isCn = looksLikeNationalCode(identifier) || /^\d{6}$/.test(identifier);
    const isEan = gtinCheckDigitOk(identifier);
    if (!isCn && !isEan) continue;
    const locator = entry.name;
    const fields = [
      isCn ? literalIdentifier('cn', identifier, 'zip_name', locator) : null,
      isEan ? literalIdentifier('ean', identifier, 'zip_name', locator) : null,
      literalText('nameOriginal', `Fotografía ${identifier}`, 'zip_name', locator, 0.4),
    ].filter((item): item is NonNullable<typeof item> => Boolean(item));
    const name = `Fotografía ${identifier}`;
    fields.push(normalizedName(name, 'zip_name', locator));
    presentations.push({ rowIndex, locator, fields, photos: [photo] });
    rowIndex += 1;
  }
  return { presentations, photos };
}
