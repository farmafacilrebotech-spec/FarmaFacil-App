/**
 * FAQs automáticas del asistente: respuestas dinámicas desde datos públicos.
 * Deterministas (sin OpenAI). No editables ni sobrescribibles por FAQs custom.
 */

import { CLIENT_AVAILABILITY_COPY } from '../catalog/stock-policy.ts';
import {
  formatPharmacyAddress,
  type PharmacyPublicContext,
} from './pharmacy-public-context.ts';

export type AutoFaqId =
  | 'hours'
  | 'location'
  | 'how_to_arrive'
  | 'phone'
  | 'services'
  | 'how_to_order'
  | 'when_pickup'
  | 'check_order'
  | 'consult_pharmacist'
  | 'save_pharmacy';

export type AutoFaqDefinition = {
  id: AutoFaqId;
  question: string;
  /** Palabras clave normalizadas para matching (sin acentos). */
  matchTerms: string[];
};

export const AUTO_FAQ_DEFINITIONS: AutoFaqDefinition[] = [
  {
    id: 'hours',
    question: '¿Cuál es vuestro horario?',
    matchTerms: ['horario', 'abrís', 'abris', 'abreis', 'cerrado', 'abierto'],
  },
  {
    id: 'location',
    question: '¿Dónde está la farmacia?',
    matchTerms: ['donde esta', 'dónde está', 'ubicacion', 'ubicación', 'direccion', 'dirección'],
  },
  {
    id: 'how_to_arrive',
    question: '¿Cómo puedo llegar?',
    matchTerms: ['como llegar', 'cómo llegar', 'llegar', 'como llego', 'cómo llego'],
  },
  {
    id: 'phone',
    question: '¿Cuál es vuestro teléfono?',
    matchTerms: ['telefono', 'teléfono', 'llamar', 'whatsapp', 'contacto'],
  },
  {
    id: 'services',
    question: '¿Qué servicios ofrecéis?',
    matchTerms: ['servicios', 'que ofrecéis', 'qué ofrecéis', 'ofrecen'],
  },
  {
    id: 'how_to_order',
    question: '¿Cómo puedo hacer un pedido?',
    matchTerms: ['hacer un pedido', 'hacer pedido', 'solicitar', 'encargar', 'pedido'],
  },
  {
    id: 'when_pickup',
    question: '¿Cuándo puedo recoger mi pedido?',
    matchTerms: ['recoger', 'recogida', 'cuando puedo recoger', 'cuándo puedo recoger'],
  },
  {
    id: 'check_order',
    question: '¿Cómo puedo consultar mi pedido?',
    matchTerms: [
      'consultar mi pedido',
      'estado del pedido',
      'seguimiento',
      'ver mi pedido',
    ],
  },
  {
    id: 'consult_pharmacist',
    question: '¿Puedo consultar al farmacéutico?',
    matchTerms: [
      'consultar al farmaceutico',
      'consultar al farmacéutico',
      'hablar con el farmaceutico',
      'hablar con el farmacéutico',
      'farmaceutico',
      'farmacéutico',
    ],
  },
  {
    id: 'save_pharmacy',
    question: '¿Cómo puedo guardar esta farmacia en mi móvil?',
    matchTerms: [
      'guardar esta farmacia',
      'guardar farmacia',
      'mis farmacias',
      'en mi movil',
      'en mi móvil',
      'pwa',
    ],
  },
];

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '');
}

export function normalizeFaqMatchText(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/[¿?¡!.,;:()[\]{}"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function missing(label: string): string {
  return `No tengo ${label} publicado en FarmaFácil. Pregunta en el mostrador o pide que lo completen en la ficha de la farmacia.`;
}

export function answerAutoFaq(
  id: AutoFaqId,
  ctx: PharmacyPublicContext,
  channel: 'kiosk' | 'customer_portal' = 'customer_portal'
): string {
  switch (id) {
    case 'hours':
      return ctx.schedule
        ? `Nuestro horario publicado es: ${ctx.schedule}.`
        : missing('el horario');
    case 'location': {
      const address = formatPharmacyAddress(ctx);
      return address
        ? `Estamos en ${address}.`
        : missing('la dirección');
    }
    case 'how_to_arrive': {
      const address = formatPharmacyAddress(ctx);
      if (!address) return missing('la dirección para indicarte cómo llegar');
      return `Puedes llegar a ${ctx.displayName} en ${address}. Si necesitas indicaciones más precisas, pregunta en el mostrador o usa un mapa con esa dirección.`;
    }
    case 'phone': {
      const bits: string[] = [];
      if (ctx.phone) bits.push(`teléfono ${ctx.phone}`);
      if (ctx.whatsapp) bits.push(`WhatsApp ${ctx.whatsapp}`);
      if (ctx.email) bits.push(`correo ${ctx.email}`);
      return bits.length
        ? `Puedes contactar con ${ctx.displayName} en: ${bits.join('; ')}.`
        : missing('un teléfono o correo de contacto');
    }
    case 'services':
      return ctx.servicesInfo
        ? `Servicios publicados: ${ctx.servicesInfo}.`
        : 'No hay un listado de servicios publicado todavía. Pregunta en el mostrador para confirmar qué pueden ofrecerte.';
    case 'how_to_order':
      return channel === 'kiosk'
        ? `Puedes buscar productos en el catálogo del kiosko y enviar una solicitud. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`
        : `Puedes solicitar productos desde el catálogo de esta farmacia en FarmaFácil (área cliente o QR). ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`;
    case 'when_pickup':
      return CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm;
    case 'check_order':
      return channel === 'kiosk'
        ? 'Si tienes un código o QR de seguimiento del pedido, úsalo para consultar el estado. También puedes preguntar en el mostrador.'
        : 'Entra en Mi cuenta → Mis pedidos, o usa el enlace/QR de seguimiento que te hayan facilitado. Si no lo encuentras, pregunta en el mostrador.';
    case 'consult_pharmacist':
      return ctx.pharmacistConsultEnabled
        ? channel === 'kiosk'
          ? 'Sí. Puedes usar el botón «Consultar al farmacéutico» aquí o acudir al mostrador. No envíes datos personales identificativos.'
          : 'Sí. Puedes usar «Consultar al farmacéutico» en el asistente (requiere cuenta) o acudir al mostrador. No envíes datos personales identificativos.'
        : 'Para una consulta profesional, acércate al mostrador. El canal digital de consulta no está habilitado en esta farmacia.';
    case 'save_pharmacy':
      return 'Desde el área cliente de FarmaFácil puedes guardar esta farmacia en «Mis farmacias» (con cuenta) e instalar la app/PWA en tu móvil si tu navegador lo permite.';
    default:
      return 'Pregunta en el mostrador para más información.';
  }
}

export function listAutoFaqsWithAnswers(
  ctx: PharmacyPublicContext,
  channel: 'kiosk' | 'customer_portal' = 'customer_portal'
): Array<{ id: AutoFaqId; question: string; answer: string }> {
  return AUTO_FAQ_DEFINITIONS.map((d) => ({
    id: d.id,
    question: d.question,
    answer: answerAutoFaq(d.id, ctx, channel),
  }));
}

/**
 * Si el mensaje encaja claramente con una FAQ automática, devuelve la respuesta.
 * No consume OpenAI.
 */
export function matchDeterministicAutoFaq(
  userMessage: string,
  ctx: PharmacyPublicContext,
  channel: 'kiosk' | 'customer_portal' = 'customer_portal'
): { id: AutoFaqId; question: string; answer: string } | null {
  const norm = normalizeFaqMatchText(userMessage);
  if (!norm || norm.length > 160) return null;

  let best: { def: AutoFaqDefinition; score: number } | null = null;
  for (const def of AUTO_FAQ_DEFINITIONS) {
    let score = 0;
    for (const term of def.matchTerms) {
      const t = normalizeFaqMatchText(term);
      if (!t) continue;
      if (norm === t) score += 10;
      else if (norm.includes(t)) score += t.length >= 8 ? 4 : 2;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { def, score };
    }
  }

  // Umbral: evita capturar conversaciones largas/ambiguas.
  if (!best || best.score < 2) return null;
  // Si el mensaje parece búsqueda de producto, no interceptar.
  if (
    /\b(crema|vitamina|proteina|protector|champu|gel|pomada|jarabe|ibuprofeno|paracetamol)\b/.test(
      norm
    ) &&
    best.def.id !== 'how_to_order'
  ) {
    return null;
  }

  return {
    id: best.def.id,
    question: best.def.question,
    answer: answerAutoFaq(best.def.id, ctx, channel),
  };
}

export function formatAutoFaqsForPrompt(
  ctx: PharmacyPublicContext,
  channel: 'kiosk' | 'customer_portal' = 'customer_portal'
): string {
  const items = listAutoFaqsWithAnswers(ctx, channel);
  return [
    'Preguntas frecuentes automáticas (dinámicas; no contradigas ni inventes):',
    ...items.map((f, i) => `${i + 1}. P: ${f.question}\n   R: ${f.answer}`),
  ].join('\n');
}
