/**
 * Contexto público de farmacia para el asistente (puro / sin I/O).
 * Fuentes de verdad: pharmacies + pharmacy_settings (+ services / consult).
 */

import { resolvePharmacyDisplayName } from '../pharmacies/display-name.ts';
import { CLIENT_AVAILABILITY_COPY } from '../catalog/stock-policy.ts';

export type PharmacyPublicContextFieldStatus = 'available' | 'missing';

export type PharmacyPublicContext = {
  pharmacyId: string;
  displayName: string;
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  country: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  schedule: string | null;
  timezone: string | null;
  web: string | null;
  servicesInfo: string | null;
  catalogMode: 'generic' | 'own';
  pharmacistConsultEnabled: boolean;
  promotionsAvailable: false;
  fields: {
    displayName: PharmacyPublicContextFieldStatus;
    address: PharmacyPublicContextFieldStatus;
    phone: PharmacyPublicContextFieldStatus;
    email: PharmacyPublicContextFieldStatus;
    schedule: PharmacyPublicContextFieldStatus;
    services: PharmacyPublicContextFieldStatus;
    catalog: PharmacyPublicContextFieldStatus;
    promotions: PharmacyPublicContextFieldStatus;
    pharmacistConsult: PharmacyPublicContextFieldStatus;
  };
};

function clean(value: unknown): string | null {
  const t = String(value ?? '').trim();
  return t || null;
}

function formatAddress(ctx: Pick<
  PharmacyPublicContext,
  'addressLine' | 'postalCode' | 'city' | 'province' | 'country'
>): string | null {
  const parts = [
    ctx.addressLine,
    [ctx.postalCode, ctx.city].filter(Boolean).join(' '),
    ctx.province,
    ctx.country &&
    ctx.country.toLowerCase() !== 'españa' &&
    ctx.country.toLowerCase() !== 'es'
      ? ctx.country
      : null,
  ]
    .map((p) => (p ? String(p).trim() : ''))
    .filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

export function buildPharmacyPublicContext(input: {
  pharmacyId: string;
  name?: string | null;
  visibleName?: string | null;
  addressLine?: string | null;
  postalCode?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  web?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  schedule?: string | null;
  timezone?: string | null;
  servicesInfo?: string | null;
  catalogMode?: string | null;
  pharmacistConsultEnabled?: boolean;
}): PharmacyPublicContext {
  const displayName = resolvePharmacyDisplayName({
    visibleName: input.visibleName,
    name: input.name,
    fallback: 'Tu farmacia',
  });
  const addressLine = clean(input.addressLine);
  const postalCode = clean(input.postalCode);
  const city = clean(input.city);
  const province = clean(input.province);
  const country = clean(input.country);
  const phone = clean(input.phone);
  const whatsapp = clean(input.whatsapp);
  const email = clean(input.email);
  const schedule = clean(input.schedule);
  const servicesInfo = clean(input.servicesInfo);
  const catalogMode = input.catalogMode === 'own' ? 'own' : 'generic';
  const pharmacistConsultEnabled = input.pharmacistConsultEnabled === true;
  /** Dirección completa = calle/vía. Ciudad sola no cuenta. */
  const hasCompleteAddress = Boolean(addressLine);

  return {
    pharmacyId: input.pharmacyId,
    displayName,
    addressLine,
    postalCode,
    city,
    province,
    country,
    phone,
    whatsapp,
    email,
    schedule,
    timezone: clean(input.timezone),
    web: clean(input.web),
    servicesInfo,
    catalogMode,
    pharmacistConsultEnabled,
    promotionsAvailable: false,
    fields: {
      displayName: displayName ? 'available' : 'missing',
      address: hasCompleteAddress ? 'available' : 'missing',
      phone: phone || whatsapp ? 'available' : 'missing',
      email: email ? 'available' : 'missing',
      schedule: schedule ? 'available' : 'missing',
      services: servicesInfo ? 'available' : 'missing',
      catalog: 'available',
      promotions: 'missing',
      pharmacistConsult: pharmacistConsultEnabled ? 'available' : 'missing',
    },
  };
}

export function formatPharmacyAddress(
  ctx: PharmacyPublicContext
): string | null {
  return formatAddress(ctx);
}

/** True solo si hay calle/vía registrada (no basta la localidad). */
export function hasCompletePharmacyAddress(
  ctx: Pick<PharmacyPublicContext, 'addressLine'>
): boolean {
  return Boolean(ctx.addressLine && ctx.addressLine.trim());
}

export function formatPharmacyPublicContextForPrompt(
  ctx: PharmacyPublicContext
): string {
  const address = formatAddress(ctx);
  const lines = [
    'Datos públicos sincronizados de la farmacia (única fuente autorizada; no inventes):',
    `- Nombre comercial: ${ctx.displayName}`,
    hasCompletePharmacyAddress(ctx) && address
      ? `- Dirección completa: ${address}`
      : ctx.city
        ? `- Dirección completa: no publicada (solo localidad: ${ctx.city}). No inventes calle ni uses la ciudad como dirección completa.`
        : '- Dirección completa: no publicada. Indica que falta completar y sugiere el mostrador.',
    ctx.phone
      ? `- Teléfono público: ${ctx.phone}`
      : '- Teléfono público: no publicado.',
    ctx.whatsapp ? `- WhatsApp público: ${ctx.whatsapp}` : null,
    ctx.email
      ? `- Correo público: ${ctx.email}`
      : '- Correo público: no publicado.',
    ctx.schedule
      ? `- Horario: ${ctx.schedule}`
      : '- Horario: no publicado. No inventes franjas.',
    ctx.servicesInfo
      ? `- Servicios publicados: ${ctx.servicesInfo}`
      : '- Servicios publicados: no hay listado. No inventes servicios.',
    `- Catálogo: modo ${ctx.catalogMode === 'own' ? 'propio' : 'genérico'}. Orienta solo con coincidencias autorizadas del sistema; precios solo si el sistema los aporta.`,
    '- Promociones: FarmaFácil no dispone aún de un módulo de promociones. No afirmes que no hay promociones ni inventes ofertas; di que no tienes esa información y sugiere preguntar en el mostrador.',
    `- Pedidos y recogida: el cliente puede solicitar productos desde el catálogo o el kiosko. ${CLIENT_AVAILABILITY_COPY.pharmacyWillConfirm}`,
    ctx.pharmacistConsultEnabled
      ? '- Consultas al farmacéutico: disponibles por el canal digital habilitado o en el mostrador.'
      : '- Consultas al farmacéutico: solo en el mostrador (canal digital no habilitado).',
    '- Si falta un dato, dilo con claridad. Nunca inventes ni uses datos fiscales/titular/credenciales.',
  ].filter(Boolean) as string[];
  return lines.join('\n');
}
