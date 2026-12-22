export type CarteraIntegrationState = 'operativa' | 'pendiente';

export type CarteraIntegration = {
  id: string;
  label: string;
  state: CarteraIntegrationState;
  detail: string;
};

export const CARTERA_INTEGRATIONS: readonly CarteraIntegration[] = [
  {
    id: 'persistencia',
    label: 'Persistencia comercial',
    state: 'operativa',
    detail:
      'Farmacias, contactos, encuestas, seguimientos y oportunidades se guardan en la base de STAGING.',
  },
  {
    id: 'presupuestos',
    label: 'Presupuestos',
    state: 'operativa',
    detail:
      'La ficha muestra presupuestos reales si existen y hay permiso. No crea presupuestos desde Cartera.',
  },
  {
    id: 'contratos',
    label: 'Contratos',
    state: 'operativa',
    detail:
      'La ficha muestra contratos reales si existen y hay permiso. No genera contratos desde Cartera.',
  },
  {
    id: 'sheets',
    label: 'Sincronización Google Sheets',
    state: 'pendiente',
    detail:
      'El mapeo de pestañas está preparado. STAGING no tiene credenciales de Google y no escribe en las hojas originales.',
  },
  {
    id: 'email',
    label: 'Envío de correo desde Cartera',
    state: 'pendiente',
    detail:
      'Se pueden registrar emails en la ficha. El envío automático no está operativo aquí.',
  },
  {
    id: 'piloto',
    label: 'Activación de piloto operativo',
    state: 'pendiente',
    detail:
      'Cartera registra el interés comercial. No activa un piloto ni da de alta una farmacia.',
  },
  {
    id: 'farmacia',
    label: 'Alta de farmacia operativa',
    state: 'pendiente',
    detail:
      'Una ficha de cartera permanece separada. La vinculación operativa solo ocurrirá con una conversión explícita posterior.',
  },
] as const;
