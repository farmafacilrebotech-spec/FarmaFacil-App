/** Nombres de interfaz. Las pestañas de Sheets siguen siendo la estructura interna. */
export const CARTERA_UI_SECTIONS = {
  pharmacies: 'Farmacias',
  surveys: 'Encuestas',
  opportunities: 'Oportunidades pendientes',
  contacts: 'Contactos',
  followups: 'Seguimientos',
  pilots: 'Pilotos',
  emails: 'Emails',
  demos: 'Demostraciones',
  quotes: 'Presupuestos',
  contracts: 'Contratos',
  general: 'Datos generales',
  indicators: 'Indicadores',
} as const;

export const EMAIL_STATUS_LABELS = {
  registrado: 'Registrado en la ficha',
  pendiente_envio: 'Pendiente de envío',
  enviado_externo: 'Enviado fuera de esta pantalla',
} as const;

export const DEMO_STATUS_LABELS = {
  prevista: 'Prevista',
  realizada: 'Realizada',
  cancelada: 'Cancelada',
} as const;
