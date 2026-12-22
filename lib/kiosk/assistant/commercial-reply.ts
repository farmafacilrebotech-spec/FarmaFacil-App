/**
 * Respuestas comerciales del asistente: conversación breve + tarjetas.
 * No enumera productos, precios ni formatos. No usa Markdown.
 */

const LIST_LINE_RE = /^\s*(?:[-*]|\d+[.)])\s+/;
const PRICE_RE = /\d+[.,]\d{2}\s*€|\b\d+\s*€/;

export function stripVisibleMarkdown(text: string): string {
  return String(text ?? '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function looksLikeProductEnumeration(text: string): boolean {
  const lines = String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const listed = lines.filter((line) => LIST_LINE_RE.test(line)).length;
  if (listed >= 2) return true;
  const priced = lines.filter((line) => PRICE_RE.test(line)).length;
  return priced >= 2;
}

export function commercialAssistantFallback(input: {
  productCount: number;
  askedBudget?: boolean;
  followUpYes?: boolean;
  channel: 'kiosk' | 'customer_portal';
}): string {
  if (input.followUpYes && input.productCount === 1) {
    return 'Esta es la opción de la que hablábamos. Si te encaja, puedes añadirla desde la ficha.';
  }
  if (input.followUpYes && input.productCount > 1) {
    return 'Hay varias opciones. ¿Cuál de ellas quieres?';
  }
  if (input.productCount <= 0) {
    return input.channel === 'kiosk'
      ? 'No he encontrado coincidencias claras en el catálogo publicado. Puedes probar el buscador o preguntar en el mostrador.'
      : 'No he encontrado coincidencias claras en el catálogo publicado. Puedes seguir buscando o consultar con tu farmacia.';
  }
  if (input.askedBudget && input.productCount === 1) {
    return 'He encontrado esta opción dentro de tu presupuesto.';
  }
  if (input.askedBudget) {
    return 'He encontrado varias opciones dentro de tu presupuesto.';
  }
  if (input.productCount === 1) {
    return 'He encontrado esta opción que podría interesarte.';
  }
  return 'He encontrado varias opciones que podrían interesarte. ¿La buscas para el rostro, las manos o el cuerpo?';
}

export function sanitizeCommercialAssistantReply(input: {
  reply: string;
  productCount: number;
  sought: boolean;
  askedBudget?: boolean;
  followUpYes?: boolean;
  channel: 'kiosk' | 'customer_portal';
}): string {
  const cleaned = stripVisibleMarkdown(input.reply);
  if (!input.sought) return cleaned;
  if (!cleaned || looksLikeProductEnumeration(input.reply) || looksLikeProductEnumeration(cleaned)) {
    return commercialAssistantFallback(input);
  }
  if (input.channel === 'kiosk') {
    return cleaned
      .replace(
        /\b(dir[ií]gete|dirigirte|ve|vete|acude|pasa)\s+al\s+kiosko\b/gi,
        'pregunta en el mostrador'
      )
      .replace(/\bal kiosko\b/gi, 'al mostrador')
      .replace(/\ben el kiosko\b/gi, 'aquí');
  }
  return cleaned;
}

export function formatCatalogHitsForConversation(input: {
  productCount: number;
  sought: boolean;
}): string {
  if (!input.sought) return '';
  if (input.productCount <= 0) {
    return [
      'Búsqueda de catálogo: sin coincidencias autorizadas.',
      'Las tarjetas no se muestran.',
      'No inventes productos, precios, disponibilidad ni plazos.',
      'No enumeres productos. No uses listas, asteriscos ni Markdown.',
    ].join('\n');
  }
  return [
    `Búsqueda de catálogo: ${input.productCount} coincidencia(s) autorizada(s).`,
    'Las tarjetas de producto se muestran al cliente a partir de este mismo conjunto.',
    'Conversa de forma breve. No enumeres nombres comerciales, precios ni formatos.',
    'No uses listas numeradas, asteriscos ni Markdown.',
    'Puedes hacer una sola pregunta aclaratoria.',
    'No inventes productos, características, indicaciones, disponibilidad, precios ni plazos.',
  ].join('\n');
}
