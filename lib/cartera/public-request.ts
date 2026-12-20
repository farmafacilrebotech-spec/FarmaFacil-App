export type PublicPortfolioRequest = {
  nombre: string;
  farmacia: string;
  email: string;
  telefono: string;
  tipoUsuario: string;
  mensaje: string;
  infoFarmacia: string;
  interes: string;
  interesEtiqueta: string;
  consentimientoPromocional: boolean;
  aceptaInformacion: boolean;
  origen: string;
  medio: string;
  campana: string;
  pieza: string;
  formulario: 'contacto' | 'comercial' | 'manual';
  source: string;
  submittedAt: string;
  taxId: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown, max: number): string {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  return raw.length > max ? raw.slice(0, max) : raw;
}

export function normalizePublicPortfolioRequest(
  raw: unknown
): { ok: true; payload: PublicPortfolioRequest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Faltan campos obligatorios' };
  }
  const body = raw as Record<string, unknown>;
  const nombre = text(body.nombre, 120);
  const email = text(body.email, 160).toLowerCase();
  const mensaje = text(body.mensaje, 4000);
  if (!nombre || !email || !mensaje) {
    return { ok: false, error: 'Faltan campos obligatorios' };
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: 'Email no válido' };
  }

  const formularioRaw = text(body.formulario, 20);
  const formulario =
    formularioRaw === 'comercial' || formularioRaw === 'manual'
      ? formularioRaw
      : 'contacto';

  const promotional =
    formulario === 'comercial' && body.consentimientoPromocional === true;
  const privacy =
    formulario === 'contacto' ||
    body.aceptaInformacion === true ||
    body.aceptarRGPD === true;

  if (formulario === 'comercial' && body.aceptaInformacion !== true) {
    return { ok: false, error: 'Falta aceptar la información de privacidad' };
  }

  return {
    ok: true,
    payload: {
      nombre,
      farmacia: text(body.farmacia, 160),
      email,
      telefono: text(body.telefono, 40),
      tipoUsuario: text(body.tipoUsuario, 40),
      mensaje,
      infoFarmacia: text(body.infoFarmacia, 4000),
      interes: text(body.interes, 80) || (formulario === 'contacto' ? 'contacto_general' : ''),
      interesEtiqueta: text(body.interesEtiqueta, 160),
      consentimientoPromocional: promotional,
      aceptaInformacion: privacy,
      origen: text(body.origen, 80),
      medio: text(body.medio, 80),
      campana: text(body.campana, 80),
      pieza: text(body.pieza, 80),
      formulario,
      source: text(body.source, 40) || formulario,
      submittedAt: text(body.submittedAt, 40) || new Date().toISOString(),
      taxId: text(body.taxId, 32).toUpperCase().replace(/\s+/g, ''),
    },
  };
}

/** Un email compartido no identifica por sí solo a la misma farmacia. */
export function portfolioMatchHint(input: {
  taxId: string;
  pharmacyName: string;
  emailAccountCount: number;
}): 'tax_id' | 'pharmacy_and_email' | 'single_email' | 'new_account' {
  if (input.taxId) return 'tax_id';
  if (input.pharmacyName) return 'pharmacy_and_email';
  if (input.emailAccountCount === 1) return 'single_email';
  return 'new_account';
}
