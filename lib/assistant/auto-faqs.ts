/**
 * FAQs automáticas del asistente: respuestas dinámicas desde datos públicos.
 * Deterministas (sin OpenAI). No editables ni sobrescribibles por FAQs custom.
 */

import { CLIENT_AVAILABILITY_COPY } from '../catalog/stock-policy.ts';
import {
  formatPharmacyAddress,
  hasCompletePharmacyAddress,
  type PharmacyPublicContext,
} from './pharmacy-public-context.ts';

export type AutoFaqId =
  | 'greeting'
  | 'hours'
  | 'location'
  | 'how_to_arrive'
  | 'phone'
  | 'services'
  | 'website'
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

export type AssistantFaqAction = {
  id: string;
  label: string;
  /**
   * link | tel | whatsapp | catalog | orders | consult | maps_qr
   * maps_qr: kiosko muestra QR para abrir Maps en el móvil.
   */
  kind:
    | 'link'
    | 'tel'
    | 'whatsapp'
    | 'catalog'
    | 'orders'
    | 'consult'
    | 'maps_qr';
  href?: string;
  /** Contenido del QR (p. ej. URL de Google Maps). */
  qrValue?: string;
};

export type AutoFaqAnswer = {
  id: AutoFaqId;
  question: string;
  answer: string;
  actions: AssistantFaqAction[];
};

export type AutoFaqChannelOpts = {
  channel?: 'kiosk' | 'customer_portal';
  /** publicId del QR (/e/{id}/…). */
  publicId?: string | null;
};

export const AUTO_FAQ_DEFINITIONS: AutoFaqDefinition[] = [
  {
    id: 'greeting',
    question: 'Hola',
    matchTerms: ['hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'hey'],
  },
  {
    id: 'hours',
    question: '¿Cuál es vuestro horario?',
    matchTerms: ['horario', 'abrís', 'abris', 'abreis', 'cerrado', 'abierto'],
  },
  {
    id: 'location',
    question: '¿Dónde está la farmacia?',
    matchTerms: [
      'donde esta',
      'dónde está',
      'ubicacion',
      'ubicación',
      'direccion',
      'dirección',
    ],
  },
  {
    id: 'how_to_arrive',
    question: '¿Cómo puedo llegar?',
    matchTerms: [
      'como llegar',
      'cómo llegar',
      'llegar',
      'como llego',
      'cómo llego',
    ],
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
    id: 'website',
    question: '¿Tenéis página web?',
    matchTerms: ['pagina web', 'página web', 'sitio web', 'web de la farmacia'],
  },
  {
    id: 'how_to_order',
    question: '¿Cómo puedo hacer un pedido?',
    matchTerms: [
      'hacer un pedido',
      'hacer pedido',
      'solicitar',
      'encargar',
      'pedido',
    ],
  },
  {
    id: 'when_pickup',
    question: '¿Cuándo puedo recoger mi pedido?',
    matchTerms: [
      'recoger',
      'recogida',
      'cuando puedo recoger',
      'cuándo puedo recoger',
    ],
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

function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '');
}

/** URL Google Maps solo con dirección completa verificada (calle), nunca solo ciudad. */
export function buildGoogleMapsUrl(
  ctx: PharmacyPublicContext
): string | null {
  if (!hasCompletePharmacyAddress(ctx)) return null;
  const address = formatPharmacyAddress(ctx);
  if (!address) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function catalogHref(opts: AutoFaqChannelOpts): string {
  if (opts.channel === 'kiosk') return '/k/catalogo';
  const id = (opts.publicId ?? '').trim();
  return id ? `/e/${id}/catalogo` : '/e';
}

function ordersHref(opts: AutoFaqChannelOpts): string {
  if (opts.channel === 'kiosk') return '/k';
  const id = (opts.publicId ?? '').trim();
  return id ? `/e/${id}/cuenta` : '/e';
}

/** Lista legible de servicios (saltos, comas o punto y coma). */
export function formatServicesList(servicesInfo: string | null): string | null {
  const raw = String(servicesInfo ?? '').trim();
  if (!raw) return null;
  const items = raw
    .split(/[\n;•·]+|,(?![^(]*\))/)
    .map((s) => s.replace(/^[-–—*\d.)\s]+/, '').trim())
    .filter(Boolean);
  if (items.length <= 1) return raw;
  return items.map((s) => `· ${s}`).join('\n');
}

export function answerAutoFaq(
  id: AutoFaqId,
  ctx: PharmacyPublicContext,
  opts: AutoFaqChannelOpts = {}
): AutoFaqAnswer {
  const channel = opts.channel ?? 'customer_portal';
  const def = AUTO_FAQ_DEFINITIONS.find((d) => d.id === id);
  const question = def?.question ?? '';
  const actions: AssistantFaqAction[] = [];

  let answer: string;

  switch (id) {
    case 'greeting':
      answer = `Hola. Soy el asistente de ${ctx.displayName}. Puedo ayudarte con horario, ubicación, catálogo y dudas habituales. No sustituyo al farmacéutico.`;
      break;
    case 'hours':
      answer = ctx.schedule
        ? `Nuestro horario publicado es: ${ctx.schedule}.`
        : missing('el horario');
      break;
    case 'location': {
      if (!hasCompletePharmacyAddress(ctx)) {
        answer = ctx.city
          ? `Sé que estamos en ${ctx.city}, pero no tengo la dirección completa publicada. Pregunta en el mostrador.`
          : missing('la dirección completa');
        break;
      }
      const address = formatPharmacyAddress(ctx)!;
      answer = `Estamos en ${address}.`;
      const maps = buildGoogleMapsUrl(ctx);
      if (maps) {
        if (channel === 'kiosk') {
          actions.push({
            id: 'maps_qr',
            label: 'Escanea para abrir en Google Maps',
            kind: 'maps_qr',
            qrValue: maps,
          });
          answer +=
            ' Escanea el QR para abrir la ubicación en Google Maps desde tu móvil (el kiosko permanece aquí).';
        } else {
          actions.push({
            id: 'maps',
            label: 'Abrir en Google Maps',
            kind: 'link',
            href: maps,
          });
        }
      }
      break;
    }
    case 'how_to_arrive': {
      if (!hasCompletePharmacyAddress(ctx)) {
        answer = missing('la dirección completa para indicarte cómo llegar');
        break;
      }
      const address = formatPharmacyAddress(ctx)!;
      answer = `Puedes llegar a ${ctx.displayName} en ${address}.`;
      const maps = buildGoogleMapsUrl(ctx);
      if (maps) {
        if (channel === 'kiosk') {
          actions.push({
            id: 'maps_qr',
            label: 'Escanea para cómo llegar',
            kind: 'maps_qr',
            qrValue: maps,
          });
          answer +=
            ' Escanea el QR para abrir la ruta en Google Maps en tu móvil.';
        } else {
          actions.push({
            id: 'maps',
            label: 'Cómo llegar (Google Maps)',
            kind: 'link',
            href: maps,
          });
        }
      }
      break;
    }
    case 'phone': {
      const bits: string[] = [];
      if (ctx.phone) {
        bits.push(`teléfono ${ctx.phone}`);
        const tel = digitsOnly(ctx.phone);
        if (tel) {
          actions.push({
            id: 'tel',
            label: channel === 'kiosk' ? `Llamar ${ctx.phone}` : 'Llamar',
            kind: 'tel',
            href: `tel:${tel}`,
          });
        }
      }
      if (ctx.whatsapp) {
        bits.push(`WhatsApp ${ctx.whatsapp}`);
        const wa = digitsOnly(ctx.whatsapp);
        if (wa) {
          const waHref = wa.startsWith('34')
            ? `https://wa.me/${wa}`
            : `https://wa.me/34${wa}`;
          actions.push({
            id: 'whatsapp',
            label: 'WhatsApp',
            kind: 'whatsapp',
            href: waHref,
          });
        }
      }
      if (ctx.email) bits.push(`correo ${ctx.email}`);
      answer = bits.length
        ? `Puedes contactar con ${ctx.displayName} en: ${bits.join('; ')}.`
        : missing('un teléfono o correo de contacto');
      break;
    }
    case 'services': {
      const list = formatServicesList(ctx.servicesInfo);
      answer = list
        ? `Servicios publicados:\n${list}`
        : 'No hay un listado de servicios publicado todavía. Pregunta en el mostrador para confirmar qué pueden ofrecerte.';
      break;
    }
    case 'website':
      if (ctx.web) {
        answer = `La página web publicada de ${ctx.displayName} es ${ctx.web}.`;
        const href = /^https?:\/\//i.test(ctx.web)
          ? ctx.web
          : `https://${ctx.web}`;
        actions.push({
          id: 'website',
          label: 'Abrir página web',
          kind: 'link',
          href,
        });
      } else {
        answer = missing('una página web');
      }
      break;
    case 'how_to_order':
      answer =
        channel === 'kiosk'
          ? `Puedes buscar productos en el catálogo del kiosko y enviar una solicitud. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`
          : `Puedes solicitar productos desde el catálogo de esta farmacia en FarmaFácil (área cliente o QR). ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`;
      actions.push({
        id: 'catalog',
        label: 'Ir al catálogo',
        kind: 'catalog',
        href: catalogHref(opts),
      });
      break;
    case 'when_pickup':
      answer = CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm;
      break;
    case 'check_order':
      answer =
        channel === 'kiosk'
          ? 'Si tienes un código o QR de seguimiento del pedido, úsalo para consultar el estado. También puedes preguntar en el mostrador.'
          : 'Entra en Mi cuenta → Mis pedidos, o usa el enlace/QR de seguimiento que te hayan facilitado. Si no lo encuentras, pregunta en el mostrador.';
      if (channel === 'customer_portal') {
        actions.push({
          id: 'orders',
          label: 'Ir a Mi cuenta / pedidos',
          kind: 'orders',
          href: ordersHref(opts),
        });
      }
      break;
    case 'consult_pharmacist':
      if (channel === 'kiosk') {
        answer =
          'Para una consulta profesional, acércate al mostrador. En el kiosko la atención es presencial; no enviamos consultas digitales desde aquí.';
        break;
      }
      if (ctx.pharmacistConsultEnabled) {
        answer =
          'Sí. Puedes usar «Consultar al farmacéutico» en el asistente (requiere cuenta) o acudir al mostrador. No envíes datos personales identificativos.';
        actions.push({
          id: 'consult',
          label: 'Consultar al farmacéutico',
          kind: 'consult',
        });
      } else {
        answer =
          'Para una consulta profesional, acércate al mostrador. El canal digital de consulta no está habilitado en esta farmacia.';
      }
      break;
    case 'save_pharmacy':
      answer =
        'Desde el área cliente de FarmaFácil puedes guardar esta farmacia en «Mis farmacias» (con cuenta) e instalar la app/PWA en tu móvil si tu navegador lo permite.';
      break;
    default:
      answer = 'Pregunta en el mostrador para más información.';
  }

  return { id, question, answer, actions };
}

export function listAutoFaqsWithAnswers(
  ctx: PharmacyPublicContext,
  opts: AutoFaqChannelOpts | 'kiosk' | 'customer_portal' = 'customer_portal'
): AutoFaqAnswer[] {
  const channelOpts: AutoFaqChannelOpts =
    typeof opts === 'string' ? { channel: opts } : opts;
  return AUTO_FAQ_DEFINITIONS.map((d) =>
    answerAutoFaq(d.id, ctx, channelOpts)
  );
}

/**
 * Si el mensaje encaja claramente con una FAQ automática, devuelve la respuesta.
 * No consume OpenAI.
 */
export function matchDeterministicAutoFaq(
  userMessage: string,
  ctx: PharmacyPublicContext,
  opts: AutoFaqChannelOpts | 'kiosk' | 'customer_portal' = 'customer_portal'
): AutoFaqAnswer | null {
  const channelOpts: AutoFaqChannelOpts =
    typeof opts === 'string' ? { channel: opts } : opts;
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

  if (!best || best.score < 2) return null;
  if (
    /\b(crema|vitamina|proteina|protector|champu|gel|pomada|jarabe|ibuprofeno|paracetamol)\b/.test(
      norm
    ) &&
    best.def.id !== 'how_to_order'
  ) {
    return null;
  }

  return answerAutoFaq(best.def.id, ctx, channelOpts);
}

/**
 * FAQs personalizadas de la farmacia (sin OpenAI). Matching por solapamiento
 * de términos con la pregunta publicada.
 */
export function matchDeterministicCustomFaq(
  userMessage: string,
  faqs: Array<{ question: string; answer: string }>
): { question: string; answer: string } | null {
  const norm = normalizeFaqMatchText(userMessage);
  if (!norm || norm.length > 160 || !faqs.length) return null;

  let best: { question: string; answer: string; score: number } | null = null;
  for (const faq of faqs) {
    const q = normalizeFaqMatchText(faq.question);
    const a = String(faq.answer ?? '').trim();
    if (!q || !a) continue;
    let score = 0;
    if (norm === q) score = 20;
    else if (norm.includes(q) || q.includes(norm)) score = 12;
    else {
      const terms = q.split(' ').filter((t) => t.length >= 3);
      for (const t of terms) {
        if (norm.includes(t)) score += t.length >= 5 ? 3 : 2;
      }
    }
    if (score >= 3 && (!best || score > best.score)) {
      best = { question: faq.question, answer: a, score };
    }
  }
  return best
    ? { question: best.question, answer: best.answer }
    : null;
}

export function formatAutoFaqsForPrompt(
  ctx: PharmacyPublicContext,
  opts: AutoFaqChannelOpts | 'kiosk' | 'customer_portal' = 'customer_portal'
): string {
  const items = listAutoFaqsWithAnswers(ctx, opts);
  return [
    'Preguntas frecuentes automáticas (dinámicas; no contradigas ni inventes):',
    ...items.map((f, i) => `${i + 1}. P: ${f.question}\n   R: ${f.answer}`),
  ].join('\n');
}

/** Mensaje cliente cuando la IA no está disponible (sin detalles técnicos). */
export const ASSISTANT_IA_UNAVAILABLE_CLIENT_MESSAGE =
  'Ahora mismo no puedo completar esa consulta. Puedes usar las preguntas frecuentes, el catálogo o acercarte al mostrador.';
