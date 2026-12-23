export const DOC_IMPORT_FORMATS = ['pdf', 'xlsx', 'csv', 'zip'] as const;
export type DocImportFormat = (typeof DOC_IMPORT_FORMATS)[number];

export const DOC_DOCUMENT_TYPES = [
  'catalog',
  'price_list_ignored',
  'photo_pack',
  'technical_sheet',
  'other',
] as const;

export const IMAGE_KINDS = [
  'product',
  'packaging',
  'logo',
  'commercial',
  'decorative',
  'range',
  'variant',
  'unknown',
] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];

export const EXTRACT_FIELDS = [
  'cn',
  'ean',
  'nameOriginal',
  'nameNormalized',
  'laboratory',
  'brand',
  'range',
  'category',
  'subcategory',
  'descriptionShort',
  'descriptionFull',
  'format',
  'capacity',
  'units',
  'variant',
  'color',
  'keywords',
  'synonyms',
  'supplierRef',
  'usageHint',
  'purposeHint',
  'recommendedPrice',
  'ingredients',
  'tags',
] as const;
export type ExtractField = (typeof EXTRACT_FIELDS)[number];

export type OriginKind = 'literal' | 'normalized' | 'ai_proposal';
export type ExtractionMethod = 'spreadsheet' | 'pdf_text' | 'ocr' | 'zip_name' | 'embedded_image' | 'ai_text' | 'ai_vision' | 'deterministic';

export type FieldFact = {
  field: ExtractField;
  original: string | null;
  proposed: string | null;
  method: ExtractionMethod;
  origin: OriginKind;
  confidence: number;
  locator: string;
};

export type ExtractedPresentation = {
  rowIndex: number;
  locator: string;
  fields: FieldFact[];
  photos: ExtractedPhoto[];
};

export type ExtractedPhoto = {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  kind: ImageKind;
  locator: string;
  identifier: string | null;
  originalFileName?: string | null;
  cropBox?: { x: number; y: number; width: number; height: number } | null;
  pageLabel?: string | null;
  cropConfidence?: number | null;
  role?: 'original' | 'crop';
  skipCrop?: boolean;
};

export type KnownMasterRef = {
  id: string;
  name: string;
  brand: string | null;
  laboratory: string | null;
  format: string | null;
  description: string | null;
  regulatoryClass: string;
  medicineId: string | null;
  publicationStatus: string;
  validationStatus: string;
  cn: string | null;
  ean: string | null;
  supplierRef: string | null;
  validatedFields: string[];
};

export type MatchDecision = {
  status: 'existing' | 'enriched' | 'new' | 'review' | 'conflict' | 'duplicate' | 'medicine' | 'rejected';
  matchKind: 'cn' | 'ean' | 'supplier' | 'name' | null;
  matchId: string | null;
  medicineExcluded: boolean;
  issues: string[];
  confidence: number;
};

export const DOC_MAX_FILE_BYTES = 40 * 1024 * 1024;
export const DOC_MAX_PDF_PAGES = 80;
export const DOC_CHUNK_UNITS = 4;
