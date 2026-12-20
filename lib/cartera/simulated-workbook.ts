import { CARTERA_SHEETS, type CarteraSheetSchema } from './sheet-schema.ts';
import type { SheetRow } from './sheet-validate.ts';

function emptyRow(sheet: CarteraSheetSchema): SheetRow {
  return Object.fromEntries(sheet.headers.map((header) => [header, '']));
}

function fill(sheet: CarteraSheetSchema, values: Record<string, string>): SheetRow {
  return { ...emptyRow(sheet), ...values };
}

/** Datos ficticios. No proceden de los Sheets originales. */
export function buildSimulatedWorkbook(): Record<string, SheetRow[]> {
  const byName = Object.fromEntries(
    CARTERA_SHEETS.map((sheet) => [sheet.pestana, sheet])
  ) as Record<string, CarteraSheetSchema>;

  return {
    Cartera_Farmacias: [
      fill(byName.Cartera_Farmacias, {
        farmacia_id: 'SIM-FAR-001',
        nombre_canonico: 'Farmacia Simulada Norte',
        'Titular / contacto principal': 'Laura Demo',
        email_referencia: 'laura.demo@example.test',
        telefono_referencia: '600000001',
        provincia: 'Valencia',
        localidad: 'Valencia',
        estado: 'Prospecto',
        Prioridad: 'Media',
        Responsable: 'Comercial demo',
        'Próxima acción': 'Llamar',
        'Fecha próxima acción': '2026-12-22',
        Fuente: 'simulacion',
        nombre_normalizado: 'farmacia simulada norte',
        creada_en: '2026-12-20',
      }),
      fill(byName.Cartera_Farmacias, {
        farmacia_id: 'SIM-FAR-002',
        nombre_canonico: 'Farmacia Simulada Sur',
        'Titular / contacto principal': 'Mario Demo',
        email_referencia: 'mario.demo@example.test',
        provincia: 'Alicante',
        localidad: 'Alicante',
        estado: 'Contactada',
        Prioridad: 'Alta',
        Fuente: 'simulacion',
        nombre_normalizado: 'farmacia simulada sur',
        creada_en: '2026-12-20',
      }),
    ],
    Encuestas: [
      fill(byName.Encuestas, {
        'ID Farmacia': 'SIM-FAR-001',
        'ID Respuesta': 'SIM-ENC-001',
        Fecha: '2026-12-18',
        'Farmacia declarada': 'Farmacia Simulada Norte',
        Titular: 'Laura Demo',
        Email: 'laura.demo@example.test',
        Provincia: 'Valencia',
        Municipio: 'Valencia',
        'Interés piloto': 'Sí',
        Fuente: 'simulacion',
      }),
    ],
    Oportunidades: [
      fill(byName.Oportunidades, {
        'ID oportunidad': 'SIM-OPP-001',
        farmacia_id: '',
        fecha_recepcion: '2026-12-19',
        nombre_persona: 'Elena Demo',
        email: 'elena.demo@example.test',
        farmacia_texto: 'Farmacia aún sin alta',
        mensaje: 'Quiero información del piloto',
        Estado: 'Nueva',
        origen: 'simulacion',
        es_prueba: 'sí',
        Fuente: 'simulacion',
      }),
      fill(byName.Oportunidades, {
        'ID oportunidad': 'SIM-OPP-002',
        farmacia_id: 'SIM-FAR-002',
        fecha_recepcion: '2026-12-19',
        nombre_persona: 'Mario Demo',
        email: 'mario.demo@example.test',
        farmacia_texto: 'Farmacia Simulada Sur',
        Estado: 'Seguimiento',
        origen: 'simulacion',
        es_prueba: 'sí',
        Fuente: 'simulacion',
      }),
    ],
    Contactos: [
      fill(byName.Contactos, {
        contacto_id: 'SIM-CON-001',
        farmacia_id: 'SIM-FAR-001',
        nombre: 'Laura Demo',
        Cargo: 'Titular',
        email: 'laura.demo@example.test',
        Origen: 'simulacion',
        creada_en: '2026-12-20',
      }),
    ],
    Seguimientos: [
      fill(byName.Seguimientos, {
        'ID actividad': 'SIM-SEG-001',
        'ID Farmacia': 'SIM-FAR-001',
        'ID oportunidad': 'SIM-OPP-001',
        Fecha: '2026-12-20',
        'Tipo acción': 'Llamada',
        Responsable: 'Comercial demo',
        Resultado: 'Pendiente',
        'Próxima acción': 'Enviar dossier',
        'Fecha próxima acción': '2026-12-22',
        Observaciones: 'Dato ficticio de staging',
      }),
    ],
    Campana_Pilotos: [
      fill(byName.Campana_Pilotos, {
        'ID Farmacia': 'SIM-FAR-001',
        'ID Respuesta': 'SIM-ENC-001',
        Farmacia: 'Farmacia Simulada Norte',
        Titular: 'Laura Demo',
        Email: 'laura.demo@example.test',
        'Tipo Campaña': 'Piloto',
        'Elegible Envío': 'No',
        'Motivo Bloqueo': 'Simulación: no se envía correo',
        'Estado Envío': 'No enviado',
      }),
    ],
    Configuracion: [
      fill(byName.Configuracion, {
        'Estados comerciales': 'Prospecto',
        Prioridades: 'Alta',
        Acciones: 'Llamada',
        Procedencia: 'simulacion',
        es_prueba: 'sí',
        excluir_indicadores: 'sí',
      }),
    ],
  };
}
