/**
 * Arquitectura futura de medicamentos por canal.
 * La clase regulatoria solo procede de AEMPS/CIMA por presentación.
 * Los circuitos públicos actuales permanecen cerrados.
 */

export const MEDICINE_NATURES = [
  'PARAPHARMACY',
  'OTC',
  'PRESCRIPTION',
  'SPECIAL_DISPENSING',
  'SNS_ACCESSORY',
  'UNKNOWN',
] as const;

export type MedicineNature = (typeof MEDICINE_NATURES)[number];

export const SALES_CHANNELS = ['kiosk', 'pharmacy_qr', 'mobile_app'] as const;
export type SalesChannel = (typeof SALES_CHANNELS)[number];

export const CHANNEL_FUNCTIONS = [
  'visibility',
  'availability',
  'request',
  'price',
  'prepaid',
  'pharmacist_validation',
  'prescription_check',
  'in_person_dispensing',
] as const;

export type ChannelFunction = (typeof CHANNEL_FUNCTIONS)[number];

export type OfficialRegulatoryInput = {
  source: 'AEMPS_CIMA' | 'SNS_NOMENCLATOR' | 'NONE';
  receta?: boolean | null;
  prescriptionConditions?: string | null;
  regulatoryClass?: string | null;
};

const SPECIAL_RE = /(uso hospitalario|diagn[oó]stico hospitalario|psic[oó]trop|estupefac)/i;

export function natureFromOfficialSource(input: OfficialRegulatoryInput): MedicineNature {
  if (input.source === 'SNS_NOMENCLATOR' || input.regulatoryClass === 'SNS_ACCESSORY') return 'SNS_ACCESSORY';
  if (input.source !== 'AEMPS_CIMA') {
    if (input.regulatoryClass === 'PARAPHARMACY') return 'PARAPHARMACY';
    return 'UNKNOWN';
  }
  const conditions = input.prescriptionConditions ?? '';
  if (SPECIAL_RE.test(conditions)) return 'SPECIAL_DISPENSING';
  if (input.receta === true || input.regulatoryClass === 'PRESCRIPTION') return 'PRESCRIPTION';
  if (input.receta === false || input.regulatoryClass === 'OTC') return 'OTC';
  return 'UNKNOWN';
}

export function aiMustNotAssignRegulatoryClass(): true {
  return true;
}

export function currentPublicRestrictionsRemain(): {
  catalog: false;
  cart: false;
  assistant: false;
  orders: false;
  payments: false;
} {
  return { catalog: false, cart: false, assistant: false, orders: false, payments: false };
}

export function futureChannelMatrix(): Record<SalesChannel, Record<ChannelFunction, 'closed_until_legal_review'>> {
  const closed = Object.fromEntries(CHANNEL_FUNCTIONS.map((item) => [item, 'closed_until_legal_review'])) as Record<
    ChannelFunction,
    'closed_until_legal_review'
  >;
  return {
    kiosk: { ...closed },
    pharmacy_qr: { ...closed },
    mobile_app: { ...closed },
  };
}

export function keepMedicineReferences(): true {
  return true;
}
