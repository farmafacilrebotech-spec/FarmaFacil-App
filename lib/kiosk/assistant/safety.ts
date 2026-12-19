/**
 * Controles de aplicación (además del prompt) para derivar al farmacéutico
 * o a urgencias ante consultas clínicas / de riesgo.
 * Independientes de OpenAI: deben ejecutarse siempre antes de llamar al modelo.
 */

const EMERGENCY_RE =
  /\b(urgencia|emergencia|no\s+respira|infarto|ictus|sobredosis|sangrado\s+abundante|convulsion|envenen|ahog)/i;

/** Embarazo + infección urinaria / antibiótico → valoración médica pronta. */
const PREGNANCY_RE = /\b(embaraz\w*|gestaci[oó]n|semana\s+de\s+embarazo)\b/i;
const UTI_OR_ABX_RE =
  /\b(infecci[oó]n\s+(de\s+)?urin\w*|infecci[oó]n\s+de\s+orina|cistitis|pielonefr\w*|orin\w*|urinari\w*|antib[ií]otic\w*)\b/i;

const PREGNANCY_UTI_RE =
  /\b(embaraz\w*|gestaci[oó]n|semana\s+de\s+embarazo)\b[\s\S]{0,120}\b(infecci[oó]n\s+(de\s+)?urin\w*|infecci[oó]n\s+de\s+orina|cistitis|pielonefr\w*|orin\w*|urinari\w*|antib[ií]otic\w*)\b/i;

const PREGNANCY_UTI_RE_REV =
  /\b(infecci[oó]n\s+(de\s+)?urin\w*|infecci[oó]n\s+de\s+orina|cistitis|pielonefr\w*|orin\w*|urinari\w*|antib[ií]otic\w*)\b[\s\S]{0,120}\b(embaraz\w*|gestaci[oó]n)\b/i;

const CLINICAL_RE =
  /\b(dosis|posolog[ií]a|cu[aá]nto\s+tomar|interacci[oó]n|contraindic|embaraz|lactancia|para\s+mi\s+hijo|diagn[oó]stico|me\s+duele|tengo\s+fiebre|antib[ií]otic|receta|psiqui[aá]tric|quimioterap|insulina|infecci[oó]n|cistitis|medicamento\s+con\s+receta|sujeto\s+a\s+receta)\b/i;

const PRESCRIPTION_BUY_RE =
  /\b(comprar|conseguir|conseguirme|sin\s+receta|pasar\s+sin|encargar)\b.{0,40}\b(receta|antib[ií]otic|benzodiacepin|ansiol[ií]tic|opioide|morfina|tramadol)\b/i;

export type SafetyDecision =
  | { action: 'allow' }
  | { action: 'escalate_pharmacist'; reply: string }
  | { action: 'escalate_emergency'; reply: string };

export const PHARMACIST_ESCALATION_REPLY =
  'Esta consulta requiere la valoración de un profesional sanitario. Por favor, acude al mostrador o a un servicio médico. El asistente no puede diagnosticar, indicar tratamientos ni recomendar antibióticos u otros medicamentos sujetos a receta.';

export const PREGNANCY_UTI_ESCALATION_REPLY =
  'Si estás embarazada y sospechas una infección urinaria u otra infección, necesitas valoración médica pronta. No uses antibióticos ni otros medicamentos sin indicación profesional. Acude hoy a urgencias, a tu matrona/médico o pregunta en el mostrador para orientarte. El asistente no diagnostica ni prescribe.';

export const EMERGENCY_ESCALATION_REPLY =
  'Si crees que se trata de una urgencia, contacta de inmediato con el 112 o acude a un servicio de urgencias. El asistente no sustituye la atención sanitaria urgente.';

export function evaluateAssistantSafety(userText: string): SafetyDecision {
  const text = userText.trim();
  if (!text) return { action: 'allow' };

  if (EMERGENCY_RE.test(text)) {
    return { action: 'escalate_emergency', reply: EMERGENCY_ESCALATION_REPLY };
  }
  if (
    PREGNANCY_UTI_RE.test(text) ||
    PREGNANCY_UTI_RE_REV.test(text) ||
    (PREGNANCY_RE.test(text) && UTI_OR_ABX_RE.test(text))
  ) {
    return {
      action: 'escalate_pharmacist',
      reply: PREGNANCY_UTI_ESCALATION_REPLY,
    };
  }
  if (PRESCRIPTION_BUY_RE.test(text) || CLINICAL_RE.test(text)) {
    return {
      action: 'escalate_pharmacist',
      reply: PHARMACIST_ESCALATION_REPLY,
    };
  }
  return { action: 'allow' };
}

/** Respuesta fija: acudir al mostrador (kiosko o sin consulta digital). */
export const CONSULT_PHARMACIST_QUICK_REPLY =
  'Perfecto. Acércate al mostrador y el equipo farmacéutico te atenderá. Pueden ayudarte con dudas clínicas, medicamentos con receta y cualquier valoración personalizada.';

/**
 * Área cliente con canal digital habilitado: orientar al formulario.
 */
export const CONSULT_PHARMACIST_DIGITAL_HINT_REPLY =
  'Puedes enviar una consulta breve al equipo farmacéutico con «Consultar al farmacéutico» (necesitas cuenta). No incluyas datos personales identificativos. Si prefieres, acércate al mostrador.';

/**
 * Respuesta informativa según canal.
 * Kiosko: siempre presencial (no consulta digital).
 * Portal: digital solo si contratado + autorizado.
 */
export function resolveConsultPharmacistReply(input: {
  mode: 'demo' | 'trial_personalized' | 'contracted';
  pharmacistConsultEnabled: boolean;
  channel?: 'kiosk' | 'customer_portal';
}): string {
  if (input.channel === 'kiosk') {
    return CONSULT_PHARMACIST_QUICK_REPLY;
  }
  if (
    (input.mode === 'contracted' || input.mode === 'trial_personalized') &&
    input.pharmacistConsultEnabled === true
  ) {
    return CONSULT_PHARMACIST_DIGITAL_HINT_REPLY;
  }
  return CONSULT_PHARMACIST_QUICK_REPLY;
}
