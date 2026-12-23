export const CATALOG_AI_SENT_FIELDS = [
  'cn',
  'ean',
  'nameOriginal',
  'nameNormalized',
  'brand',
  'laboratory',
  'format',
  'category',
  'subcategory',
  'descriptionFull',
  'descriptionShort',
  'purposeHint',
  'usageHint',
  'ingredients',
  'synonyms',
  'keywords',
  'supplierRef',
  'recommendedPrice',
] as const;

export const CATALOG_AI_DISCLOSURE = [
  'Se enviarán solo datos de producto: nombre, marca, laboratorio, presentación, CN o EAN si constan, descripción, uso, ingredientes, categoría y PVPR.',
  'No se envían precios de compra, descuentos, condiciones comerciales, datos personales ni documentación auxiliar.',
].join(' ');
