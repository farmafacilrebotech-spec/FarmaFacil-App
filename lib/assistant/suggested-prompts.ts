/**
 * Preguntas sugeridas pulsables (kiosko + móvil).
 * Solo muestran opciones compatibles con canal / módulos activos.
 */

import type { AutoFaqId } from '@/lib/assistant/auto-faqs';

export type SuggestedPrompt = {
  id: string;
  label: string;
  /** Texto que se envía al chat al pulsar. */
  message: string;
  /** Icono lucide sugerido (nombre). */
  icon:
    | 'search'
    | 'home'
    | 'package'
    | 'clock'
    | 'map'
    | 'sparkles'
    | 'tag'
    | 'info'
    | 'stethoscope';
  /** Si true, requiere consult farmacéutico habilitado. */
  requiresConsult?: boolean;
  faqId?: AutoFaqId;
};

const BASE_PROMPTS: SuggestedPrompt[] = [
  {
    id: 'find_product',
    label: 'Encontrar un producto',
    message: 'Quiero encontrar un producto del catálogo',
    icon: 'search',
    faqId: 'how_to_order',
  },
  {
    id: 'order_home',
    label: 'Pedir desde casa',
    message: '¿Puedo hacer un pedido desde casa?',
    icon: 'home',
    faqId: 'order_from_home',
  },
  {
    id: 'check_order',
    label: 'Consultar mi pedido',
    message: '¿Cómo puedo consultar el estado de mi pedido?',
    icon: 'package',
    faqId: 'check_order',
  },
  {
    id: 'hours',
    label: 'Consultar horarios',
    message: '¿Cuál es vuestro horario?',
    icon: 'clock',
    faqId: 'hours',
  },
  {
    id: 'location',
    label: 'Dónde estamos',
    message: '¿Dónde está la farmacia?',
    icon: 'map',
    faqId: 'location',
  },
  {
    id: 'services',
    label: 'Servicios de la farmacia',
    message: '¿Qué servicios ofrecéis?',
    icon: 'sparkles',
    faqId: 'services',
  },
  {
    id: 'promos',
    label: 'Ver promociones',
    message: '¿Tenéis promociones activas?',
    icon: 'tag',
    faqId: 'promotions',
  },
  {
    id: 'how_ff',
    label: 'Cómo funciona FarmaFácil',
    message: '¿Cómo funciona FarmaFácil?',
    icon: 'info',
    faqId: 'how_farmafacil',
  },
  {
    id: 'consult',
    label: 'Consultar al farmacéutico',
    message: 'Quiero consultar al farmacéutico',
    icon: 'stethoscope',
    requiresConsult: true,
    faqId: 'consult_pharmacist',
  },
];

export function listSuggestedAssistantPrompts(input: {
  channel: 'kiosk' | 'customer_portal';
  pharmacistConsultEnabled: boolean;
}): SuggestedPrompt[] {
  return BASE_PROMPTS.filter((p) => {
    if (p.id === 'promos') return false;
    if (p.requiresConsult && !input.pharmacistConsultEnabled) return false;
    return true;
  });
}

/** Respuesta segura cuando no hay match ni IA. */
export function buildAssistantNoMatchFallback(input: {
  channel: 'kiosk' | 'customer_portal';
  pharmacistConsultEnabled: boolean;
}): { reply: string; suggestions: SuggestedPrompt[] } {
  const suggestions = listSuggestedAssistantPrompts(input);
  const lines = suggestions.map((s) => `· ${s.label}`).join('\n');
  const reply =
    input.channel === 'kiosk'
      ? `No tengo una respuesta concreta para eso. Puedes probar una de estas opciones o acercarte al mostrador:\n${lines}`
      : `No tengo una respuesta concreta para eso. Prueba una pregunta sugerida o el catálogo. Si necesitas ayuda sanitaria, ${
          input.pharmacistConsultEnabled
            ? 'puedes consultar al farmacéutico (con cuenta).'
            : 'acércate al mostrador.'
        }\n\n${lines}`;
  return { reply, suggestions };
}
