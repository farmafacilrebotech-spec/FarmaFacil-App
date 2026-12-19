/**
 * FAQs automáticas del asistente: respuestas dinámicas desde datos públicos.
 * Deterministas (sin OpenAI). No editables ni sobrescribibles por FAQs custom.
 * Respuestas y acciones dependen del canal (kiosko vs área cliente).
 */

import { CLIENT_AVAILABILITY_COPY } from '../catalog/stock-policy.ts';
import { pharmacyEntrypointPublicUrl } from '../kiosk/entrypoint-url.ts';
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
  | 'order_from_home'
  | 'pending_orders'
  | 'when_pickup'
  | 'check_order'
  | 'consult_pharmacist'
  | 'save_pharmacy'
  | 'mobile_app'
  | 'promotions'
  | 'how_farmafacil';

export type AutoFaqDefinition = {
  id: AutoFaqId;
  question: string;
  /** Palabras clave normalizadas para matching (sin acentos). */
  matchTerms: string[];
  /** Prioridad relativa cuando varias FAQs puntúan (mayor gana). */
  priority?: number;
};

export type AssistantFaqAction = {
  id: string;
  label: string;
  /**
   * link | tel | whatsapp | catalog | orders | consult | maps_qr | entrypoint_qr
   * maps_qr / entrypoint_qr: kiosko muestra QR (no abre navegador externo).
   */
  kind:
    | 'link'
    | 'tel'
    | 'whatsapp'
    | 'catalog'
    | 'orders'
    | 'consult'
    | 'maps_qr'
    | 'entrypoint_qr';
  href?: string;
  /** Contenido del QR (p. ej. URL de Google Maps o /e/{publicId}). */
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
    matchTerms: [
      'horario',
      'abrís',
      'abris',
      'abreis',
      'abreis',
      'cerrado',
      'abierto',
      'a que hora',
      'a qué hora',
      'cerrais',
      'cerráis',
      'cerramos',
      'abrimos',
      'sabados',
      'sábados',
      'domingo',
      'festivo',
      'festivos',
    ],
  },
  {
    id: 'location',
    question: '¿Dónde está la farmacia?',
    matchTerms: [
      'donde esta',
      'dónde está',
      'donde estais',
      'dónde estáis',
      'ubicacion',
      'ubicación',
      'direccion',
      'dirección',
      'como llegar',
      'dónde estamos',
      'donde estamos',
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
    matchTerms: [
      'servicios',
      'que ofrecéis',
      'qué ofrecéis',
      'que ofreceis',
      'qué ofreceis',
      'ofrecen',
      'que servicios',
      'qué servicios',
      'servicios ofrecéis',
      'servicios ofreceis',
    ],
  },
  {
    id: 'website',
    question: '¿Tenéis página web?',
    matchTerms: ['pagina web', 'página web', 'sitio web', 'web de la farmacia'],
  },
  {
    id: 'order_from_home',
    question: '¿Puedo pedir desde casa?',
    priority: 12,
    matchTerms: [
      'pedir desde casa',
      'pedido desde casa',
      'encargar desde casa',
      'encargos desde casa',
      'productos desde casa',
      'desde casa',
      'desde el movil',
      'desde el móvil',
      'desde mi movil',
      'desde mi móvil',
      'encargos desde el movil',
      'encargos desde el móvil',
      'hacer encargos desde el movil',
      'hacer encargos desde el móvil',
      'pedir desde el movil',
      'pedir desde el móvil',
      'acceso desde el movil',
      'acceso desde el móvil',
      'en casa',
    ],
  },
  {
    id: 'mobile_app',
    question: '¿Tenéis aplicación?',
    priority: 12,
    matchTerms: [
      'teneis aplicacion',
      'tenéis aplicación',
      'teneis app',
      'tenéis app',
      'aplicacion movil',
      'aplicación móvil',
      'descargar la app',
      'descargo la app',
      'como me descargo',
      'cómo me descargo',
      'instalar la app',
      'app de la farmacia',
      'teneis una aplicacion',
      'tenéis una aplicación',
      'hay app',
    ],
  },
  {
    id: 'how_farmafacil',
    question: '¿Cómo funciona FarmaFácil?',
    priority: 11,
    matchTerms: [
      'como funciona farmafacil',
      'cómo funciona farmafacil',
      'que es farmafacil',
      'qué es farmafacil',
      'farmafacil',
      'preguntas frecuentes',
      'que puedes hacer',
      'qué puedes hacer',
      'en que me ayudas',
      'en qué me ayudas',
    ],
  },
  {
    id: 'promotions',
    question: '¿Tenéis promociones?',
    priority: 10,
    matchTerms: [
      'promociones',
      'promocion',
      'promoción',
      'ofertas',
      'descuentos',
      'rebajas',
    ],
  },
  {
    id: 'pending_orders',
    question: '¿Hacéis pendientes?',
    priority: 11,
    matchTerms: [
      'haceis pendientes',
      'hacéis pendientes',
      'hacen pendientes',
      'pendientes',
      'encargos',
      'reservas de productos',
      'reservar productos',
    ],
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
      'pedir ahora',
      'pedir aqui',
      'pedir aquí',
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
      'mi pedido',
      'donde esta mi pedido',
      'dónde está mi pedido',
      'consultar pedido',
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
    priority: 11,
    matchTerms: [
      'guardar esta farmacia',
      'guardar farmacia',
      'como guardo esta farmacia',
      'cómo guardo esta farmacia',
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

function accountHref(opts: AutoFaqChannelOpts): string {
  const id = (opts.publicId ?? '').trim();
  return id ? `/e/${id}/cuenta` : '/e';
}

function savedPharmaciesHref(): string {
  return '/cuenta/mis-farmacias';
}

/** URL absoluta del área cliente de esta farmacia (dominio del entorno). */
export function pharmacyClientAccessUrl(
  publicId: string | null | undefined
): string | null {
  const id = String(publicId ?? '').trim();
  if (!id) return null;
  return pharmacyEntrypointPublicUrl(id);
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

const MOBILE_ACCESS_ADVANTAGES =
  'Desde el móvil puedes consultar el catálogo sin registrarte, solicitar productos cuando te venga bien, guardar esta farmacia y seguir tus pedidos. No necesitas estar en el kiosko.';

function pushEntrypointCaptureActions(
  actions: AssistantFaqAction[],
  opts: AutoFaqChannelOpts,
  channel: 'kiosk' | 'customer_portal'
): void {
  const url = pharmacyClientAccessUrl(opts.publicId);
  if (channel === 'kiosk') {
    if (url) {
      actions.push({
        id: 'entrypoint_qr',
        label: 'Escanea para abrir esta farmacia en tu móvil',
        kind: 'entrypoint_qr',
        qrValue: url,
      });
    }
    actions.push({
      id: 'catalog_now',
      label: 'Ver catálogo en este kiosko',
      kind: 'catalog',
      href: '/k/catalogo',
    });
    return;
  }
  actions.push({
    id: 'catalog',
    label: 'Ir al catálogo',
    kind: 'catalog',
    href: catalogHref(opts),
  });
  actions.push({
    id: 'save_pharmacy',
    label: 'Mis farmacias / guardar',
    kind: 'link',
    href: savedPharmaciesHref(),
  });
  actions.push({
    id: 'account',
    label: 'Mi cuenta',
    kind: 'orders',
    href: accountHref(opts),
  });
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
        if (channel !== 'kiosk') {
          const href = /^https?:\/\//i.test(ctx.web)
            ? ctx.web
            : `https://${ctx.web}`;
          actions.push({
            id: 'website',
            label: 'Abrir página web',
            kind: 'link',
            href,
          });
        }
      } else {
        answer = missing('una página web');
      }
      break;
    case 'how_to_order':
      answer =
        channel === 'kiosk'
          ? `Puedes buscar productos en el catálogo de este kiosko y enviar una solicitud ahora. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm} Si prefieres hacerlo más tarde desde casa, pregunta «¿Puedo pedir desde casa?» y te muestro el acceso para tu móvil.`
          : `Puedes solicitar productos desde el catálogo de esta farmacia ahora. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm} No hace falta cuenta para consultar el catálogo.`;
      actions.push({
        id: 'catalog',
        label: channel === 'kiosk' ? 'Ir al catálogo del kiosko' : 'Ir al catálogo',
        kind: 'catalog',
        href: catalogHref(opts),
      });
      break;
    case 'order_from_home':
      answer =
        channel === 'kiosk'
          ? `Sí. ${MOBILE_ACCESS_ADVANTAGES} Escanea el QR con tu móvil para abrir el acceso de ${ctx.displayName}. El catálogo se puede consultar sin registrarte.`
          : `Sí. ${MOBILE_ACCESS_ADVANTAGES} Ya estás en el acceso de ${ctx.displayName}: usa el catálogo o guarda la farmacia en Mi cuenta.`;
      pushEntrypointCaptureActions(actions, opts, channel);
      break;
    case 'mobile_app':
      answer =
        channel === 'kiosk'
          ? `FarmaFácil funciona como web/app en el móvil (PWA): no hace falta una tienda para empezar. ${MOBILE_ACCESS_ADVANTAGES} Escanea el QR para abrir esta farmacia en tu teléfono e instalarla desde el navegador si lo deseas.`
          : `FarmaFácil funciona como web/app en tu móvil (PWA). Puedes usarla desde el navegador y, si tu sistema lo permite, añadirla a la pantalla de inicio. ${MOBILE_ACCESS_ADVANTAGES}`;
      pushEntrypointCaptureActions(actions, opts, channel);
      break;
    case 'how_farmafacil':
      answer =
        channel === 'kiosk'
          ? `FarmaFácil te ayuda en el kiosko y en el móvil: catálogo, encargos, horario y ubicación de ${ctx.displayName}. No sustituyo al farmacéutico. Prueba las preguntas sugeridas o escanea el QR para continuar en tu teléfono.`
          : `FarmaFácil te permite consultar el catálogo de ${ctx.displayName}, solicitar productos, seguir pedidos y resolver dudas habituales. No sustituyo al farmacéutico. Usa las preguntas sugeridas o el catálogo.`;
      pushEntrypointCaptureActions(actions, opts, channel);
      break;
    case 'promotions':
      answer =
        'No invento ofertas ni precios. Consulta el catálogo o pregunta en el mostrador por las promociones vigentes de esta farmacia.';
      actions.push({
        id: 'catalog',
        label: channel === 'kiosk' ? 'Ver catálogo en el kiosko' : 'Ir al catálogo',
        kind: 'catalog',
        href: catalogHref(opts),
      });
      break;
    case 'pending_orders':
      answer =
        channel === 'kiosk'
          ? `Sí: puedes solicitar productos (pendientes/encargos) desde el catálogo del kiosko o más tarde desde tu móvil. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`
          : `Sí: puedes solicitar productos (pendientes/encargos) desde el catálogo. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`;
      actions.push({
        id: 'catalog',
        label: channel === 'kiosk' ? 'Ver catálogo en el kiosko' : 'Ir al catálogo',
        kind: 'catalog',
        href: catalogHref(opts),
      });
      if (channel === 'kiosk' && pharmacyClientAccessUrl(opts.publicId)) {
        actions.push({
          id: 'entrypoint_qr',
          label: 'También desde el móvil (escanea el QR)',
          kind: 'entrypoint_qr',
          qrValue: pharmacyClientAccessUrl(opts.publicId)!,
        });
      }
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
        channel === 'kiosk'
          ? `Para guardar ${ctx.displayName} en tu móvil, escanea el QR del acceso FarmaFácil de esta farmacia. Podrás consultar el catálogo sin registrarte y, con cuenta, guardarla en «Mis farmacias» e instalar la PWA si tu navegador lo permite.`
          : `Puedes guardar ${ctx.displayName} en «Mis farmacias» (con cuenta) e instalar la app/PWA en tu móvil si tu navegador lo permite. El catálogo se puede consultar sin registrarte.`;
      pushEntrypointCaptureActions(actions, opts, channel);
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

  const remoteIntent =
    /\b(casa|movil|app|aplicacion|descarg|guardar esta farmacia|guardo esta farmacia|mis farmacias)\b/.test(
      norm
    ) || /\bdesde\s+(casa|el\s+movil|mi\s+movil)\b/.test(norm);

  let best: { def: AutoFaqDefinition; score: number } | null = null;
  for (const def of AUTO_FAQ_DEFINITIONS) {
    let score = 0;
    for (const term of def.matchTerms) {
      const t = normalizeFaqMatchText(term);
      if (!t) continue;
      if (norm === t) score += 10;
      else if (norm.includes(t)) score += t.length >= 8 ? 4 : 2;
    }
    if (score > 0) {
      score += def.priority ?? 0;
      // Pedido «ahora» no debe ganar a «desde casa / móvil / app».
      if (remoteIntent && def.id === 'how_to_order') {
        score = Math.min(score, 2);
      }
      if (
        remoteIntent &&
        (def.id === 'order_from_home' ||
          def.id === 'mobile_app' ||
          def.id === 'save_pharmacy')
      ) {
        score += 6;
      }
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
    best.def.id !== 'how_to_order' &&
    best.def.id !== 'order_from_home' &&
    best.def.id !== 'pending_orders'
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
      const stop = new Set([
        'prueba',
        'farmacia',
        'producto',
        'ficticio',
        'hola',
        'gracias',
        'para',
        'como',
        'cual',
        'tiene',
        'teneis',
      ]);
      const terms = q.split(' ').filter((t) => t.length >= 3 && !stop.has(t));
      let matched = 0;
      for (const t of terms) {
        if (norm.includes(t)) {
          matched += 1;
          score += t.length >= 5 ? 3 : 2;
        }
      }
      if (matched < 2) score = 0;
    }
    if (score >= 6 && (!best || score > best.score)) {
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
  'Ahora mismo no puedo completar esa consulta con IA. Prueba una pregunta sugerida, el catálogo o acércate al mostrador.';
